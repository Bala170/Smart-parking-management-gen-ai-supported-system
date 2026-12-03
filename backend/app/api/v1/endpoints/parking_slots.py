from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.deps import get_current_user, require_admin
from app.models.parking_session import ParkingSession
from app.models.parking_slot import ParkingSlot
from app.models.user import User
from app.models.vehicle import Vehicle
from app.schemas.parking_slot import SlotCreate, SlotResponse, SlotSummary, SlotUpdate
from app.services.audit import log_event
from app.services.billing import tariff_for

router = APIRouter()


def slot_to_dict(db: Session, slot: ParkingSlot, viewer: Optional[User]) -> dict:
    data = {
        "id": slot.id, "slot_code": slot.slot_code, "zone": slot.zone, "type": slot.type,
        "status": slot.status, "note": slot.note, "hourly_rate": tariff_for(slot.type),
        "updated_at": slot.updated_at, "is_mine": False,
    }
    session = db.get(ParkingSession, slot.session_id) if slot.session_id else None
    if session and viewer and session.user_id == viewer.id:
        data["is_mine"] = True
    # Plates and session details are visible to admins and to the slot's own driver only.
    if session and viewer and (viewer.role == "admin" or data["is_mine"]):
        vehicle = db.get(Vehicle, session.vehicle_id)
        data.update(vehicle_number=vehicle.vehicle_number if vehicle else None,
                    session_code=session.session_code, entry_time=session.entry_time)
    return data


def summarize(slots: list[ParkingSlot]) -> dict:
    total = len(slots)
    count = lambda s: sum(1 for x in slots if x.status == s)  # noqa: E731
    occupied = count("OCCUPIED")
    return {"total": total, "available": count("AVAILABLE"), "occupied": occupied,
            "reserved": count("RESERVED"), "maintenance": count("MAINTENANCE"),
            "occupancy_percentage": round(occupied * 100 / total) if total else 0}


@router.get("", response_model=list[SlotResponse])
def list_slots(zone: Optional[str] = None, db: Session = Depends(get_db),
               current_user: User = Depends(get_current_user)):
    q = db.query(ParkingSlot)
    if zone:
        q = q.filter(ParkingSlot.zone == zone)
    return [slot_to_dict(db, s, current_user) for s in q.order_by(ParkingSlot.slot_code).all()]


@router.get("/summary", response_model=SlotSummary)
def slot_summary(db: Session = Depends(get_db)):
    """Public availability summary (no login needed) for display boards."""
    return summarize(db.query(ParkingSlot).all())


@router.post("", response_model=SlotResponse, status_code=201)
def create_slot(data: SlotCreate, request: Request, db: Session = Depends(get_db),
                admin: User = Depends(require_admin)):
    code = data.slot_code.strip().upper()
    if db.query(ParkingSlot).filter(ParkingSlot.slot_code == code).first():
        raise HTTPException(400, "Slot code already exists")
    slot = ParkingSlot(**{**data.model_dump(), "slot_code": code, "zone": data.zone.strip().upper()})
    db.add(slot)
    log_event(db, "SLOT_CREATED", action="ADMIN_SLOT_CREATE", user_id=admin.id, request=request,
              gate_node="Admin Console", details=f"Slot {code} ({data.type}) created")
    db.commit()
    db.refresh(slot)
    return slot_to_dict(db, slot, admin)


@router.patch("/{slot_id}", response_model=SlotResponse)
def update_slot(slot_id: int, data: SlotUpdate, request: Request, db: Session = Depends(get_db),
                admin: User = Depends(require_admin)):
    slot = db.get(ParkingSlot, slot_id)
    if not slot:
        raise HTTPException(404, "Slot not found")
    changes = data.model_dump(exclude_unset=True)
    if "status" in changes and changes["status"] and slot.session_id:
        raise HTTPException(409, "Slot holds an active parking session; it can only be freed by a vehicle exit")
    for field, value in changes.items():
        if field == "status" and value is None:
            continue
        setattr(slot, field, value)
    log_event(db, "SLOT_OVERRIDE", action="ADMIN_SLOT_UPDATE", user_id=admin.id, request=request,
              gate_node="Admin Console", details=f"Slot {slot.slot_code} updated: {changes}")
    db.commit()
    db.refresh(slot)
    return slot_to_dict(db, slot, admin)
