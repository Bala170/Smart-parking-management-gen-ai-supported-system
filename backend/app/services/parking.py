"""Parking session lifecycle and response builders."""
from datetime import datetime
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.delegation import DelegationAuthorization
from app.models.digital_token import DigitalParkingToken
from app.models.parking_session import ParkingSession
from app.models.parking_slot import ParkingSlot
from app.models.user import User
from app.models.vehicle import Vehicle
from app.services.audit import log_event
from app.services.billing import billing_state, tariff_for
from app.services.notify import notify
from app.utils.time import utc_now

# Which slot types each vehicle type may occupy (first entry is preferred).
COMPATIBLE_SLOTS = {
    "Two-Wheeler": ["Two-Wheeler"],
    "Four-Wheeler": ["Four-Wheeler", "Standard"],
    "Four-Wheeler (EV)": ["EV Charging", "Four-Wheeler", "Standard"],
}
DEFAULT_EXIT_GATE = "Gate 2 - Exit"
DEFAULT_ENTRY_GATE = "Gate 1 - Entry"


def compatible_types(vehicle_type: Optional[str]) -> list[str]:
    return COMPATIBLE_SLOTS.get(vehicle_type or "", ["Standard", "Four-Wheeler"])


def find_free_slot(db: Session, vehicle: Vehicle) -> Optional[ParkingSlot]:
    for slot_type in compatible_types(vehicle.type):
        slot = (db.query(ParkingSlot)
                .filter(ParkingSlot.status == "AVAILABLE", ParkingSlot.type == slot_type)
                .order_by(ParkingSlot.slot_code).with_for_update().first())
        if slot:
            return slot
    return None


def start_session(db: Session, vehicle: Vehicle, slot: Optional[ParkingSlot], gate: Optional[str],
                  *, source: str, request=None) -> ParkingSession:
    if vehicle.parking_status == "Parked" or vehicle.active_session_id:
        raise HTTPException(409, "Vehicle already has an active parking session")
    if slot is None:
        slot = find_free_slot(db, vehicle)
        if slot is None:
            raise HTTPException(409, "No compatible parking slot is available right now")
    else:
        if slot.status != "AVAILABLE":
            raise HTTPException(409, f"Slot {slot.slot_code} is not available")
        if slot.type not in compatible_types(vehicle.type):
            raise HTTPException(400, f"Slot {slot.slot_code} ({slot.type}) does not fit a {vehicle.type}")

    now = utc_now()
    session = ParkingSession(
        session_code=f"TMP-{now.timestamp()}", vehicle_id=vehicle.id, slot_id=slot.id,
        user_id=vehicle.owner_id, entry_gate=gate or DEFAULT_ENTRY_GATE,
        exit_gate_assigned=DEFAULT_EXIT_GATE, entry_time=now, hourly_rate=tariff_for(slot.type),
        current_fee=0.0, status="ACTIVE", payment_status="Unpaid", gate_status="LOCKED",
    )
    db.add(session)
    db.flush()
    session.session_code = f"PS-{now.year}-{session.id:05d}"
    slot.status, slot.vehicle_id, slot.session_id, slot.updated_at = "OCCUPIED", vehicle.id, session.id, now
    vehicle.parking_status, vehicle.active_session_id, vehicle.slot_id = "Parked", session.id, slot.id

    log_event(db, "VEHICLE_ENTRY", action=f"{source}_ENTRY", user_id=vehicle.owner_id, vehicle_id=vehicle.id,
              gate_node=session.entry_gate, request=request,
              details=f"Session {session.session_code} started in slot {slot.slot_code} ({source})")
    notify(db, vehicle.owner_id, "Vehicle parked",
           f"{vehicle.vehicle_number} parked in slot {slot.slot_code} at {session.entry_gate}. "
           f"Tariff ₹{session.hourly_rate:.0f}/hour.", "Entry")
    return session


def complete_session(db: Session, session: ParkingSession, method: str, gate: Optional[str]) -> None:
    now = utc_now()
    session.exit_time = now
    state = billing_state(db, session, now)
    session.duration_minutes = state["duration_minutes"]
    session.current_fee = state["current_fee"]
    session.status = "COMPLETED"
    session.gate_status = "OPENED"
    session.retrieval_method = method
    session.payment_status = "Paid" if state["amount_due"] <= 0 else "Unpaid"

    slot = db.get(ParkingSlot, session.slot_id)
    if slot:
        slot.status, slot.vehicle_id, slot.session_id, slot.updated_at = "AVAILABLE", None, None, now
    vehicle = db.get(Vehicle, session.vehicle_id)
    if vehicle:
        vehicle.parking_status, vehicle.active_session_id, vehicle.slot_id = "Idle", None, None

    db.query(DigitalParkingToken).filter(DigitalParkingToken.session_id == session.id,
                                         DigitalParkingToken.status == "ACTIVE").update({"status": "EXPIRED"})
    db.query(DelegationAuthorization).filter(DelegationAuthorization.session_id == session.id,
                                             DelegationAuthorization.status == "ACTIVE").update({"status": "EXPIRED"})
    notify(db, session.user_id, "Vehicle exited",
           f"Session {session.session_code} closed at {gate or DEFAULT_EXIT_GATE} via {method}. "
           f"Total fee ₹{session.current_fee:.2f}.", "Exit", "success")


def refresh_fee(db: Session, session: ParkingSession) -> dict:
    state = billing_state(db, session)
    if session.status == "ACTIVE":
        session.current_fee = state["current_fee"]
        session.duration_minutes = state["duration_minutes"]
    return state


def payment_label(state: dict) -> str:
    if state["amount_due"] <= 0 and state["amount_paid"] > 0:
        return "Paid"
    if state["amount_paid"] > 0:
        return "Top-up Due"
    return "Unpaid"


def session_to_dict(db: Session, s: ParkingSession, now: Optional[datetime] = None) -> dict:
    vehicle = db.get(Vehicle, s.vehicle_id)
    slot = db.get(ParkingSlot, s.slot_id)
    owner = db.get(User, s.user_id)
    state = billing_state(db, s, now)
    token = (db.query(DigitalParkingToken)
             .filter(DigitalParkingToken.session_id == s.id, DigitalParkingToken.status == "ACTIVE")
             .order_by(DigitalParkingToken.id.desc()).first())
    delegation = (db.query(DelegationAuthorization)
                  .filter(DelegationAuthorization.session_id == s.id, DelegationAuthorization.status == "ACTIVE")
                  .order_by(DelegationAuthorization.id.desc()).first())
    return {
        "id": s.id, "session_code": s.session_code, "vehicle_id": s.vehicle_id,
        "vehicle_number": vehicle.vehicle_number if vehicle else None,
        "vehicle_model": vehicle.model if vehicle else None,
        "vehicle_type": vehicle.type if vehicle else None,
        "rfid_tag": vehicle.rfid_tag if vehicle else None,
        "rfid_status": vehicle.rfid_status if vehicle else None,
        "slot_id": s.slot_id, "slot_code": slot.slot_code if slot else None, "zone": slot.zone if slot else None,
        "user_id": s.user_id, "owner_name": owner.full_name if owner else None,
        "owner_phone": owner.phone if owner else None,
        "entry_gate": s.entry_gate, "exit_gate_assigned": s.exit_gate_assigned,
        "entry_time": s.entry_time, "exit_time": s.exit_time,
        "duration_minutes": state["duration_minutes"], "hourly_rate": s.hourly_rate,
        "current_fee": state["current_fee"], "amount_paid": state["amount_paid"], "amount_due": state["amount_due"],
        "currency": s.currency or "INR", "status": s.status,
        "payment_status": payment_label(state),
        "gate_status": s.gate_status, "retrieval_method": s.retrieval_method,
        "active_token_code": token.token_code if token else None,
        "active_delegation_code": delegation.delegation_code if delegation else None,
    }
