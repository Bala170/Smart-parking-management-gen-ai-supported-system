"""Endpoints for physical gate controllers (RFID reader + boom barrier + QR scanner).

Hardware authenticates with the X-Device-Key header; operators can call the same endpoints
from the admin Gate Console with their JWT. Response `gate_action` tells the controller
whether to OPEN the barrier or HOLD it closed."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.rate_limit import rate_limit
from app.deps import require_gate_actor
from app.models.user import User
from app.models.vehicle import Vehicle
from app.schemas.retrieval import EntryRequest, ExitRequest, ExitResult
from app.schemas.vehicle import normalize_plate
from app.services.audit import log_event
from app.services.exit_gate import process_exit
from app.services.parking import session_to_dict, start_session

router = APIRouter()


@router.post("/entry", dependencies=[Depends(rate_limit("gate_entry", 120, 60))])
def gate_entry(data: EntryRequest, request: Request, db: Session = Depends(get_db),
               operator: Optional[User] = Depends(require_gate_actor)):
    vehicle = None
    if data.rfid_tag:
        vehicle = db.query(Vehicle).filter(Vehicle.rfid_tag == data.rfid_tag.strip().upper()).first()
        if vehicle and vehicle.rfid_status != "Active":
            log_event(db, "ENTRY_REJECTED", action="RFID_ENTRY", status="REJECTED", vehicle_id=vehicle.id,
                      gate_node=data.gate, request=request, details=f"Tag {data.rfid_tag} not active", commit=True)
            return {"granted": False, "gate_action": "HOLD", "reason": f"RFID tag {vehicle.rfid_status.lower()}"}
    elif data.vehicle_number and operator is not None:
        try:
            vehicle = db.query(Vehicle).filter(Vehicle.vehicle_number == normalize_plate(data.vehicle_number)).first()
        except ValueError as exc:
            raise HTTPException(422, str(exc))
    else:
        raise HTTPException(400, "rfid_tag required (vehicle_number allowed for operators)")
    if not vehicle:
        log_event(db, "ENTRY_REJECTED", action="RFID_ENTRY", status="REJECTED", gate_node=data.gate, request=request,
                  details=f"Unregistered credential {data.rfid_tag or data.vehicle_number}", commit=True)
        return {"granted": False, "gate_action": "HOLD", "reason": "Vehicle not registered"}
    try:
        session = start_session(db, vehicle, None, data.gate, source="RFID" if data.rfid_tag else "OPERATOR",
                                request=request)
    except HTTPException as exc:
        log_event(db, "ENTRY_REJECTED", action="RFID_ENTRY", status="REJECTED", vehicle_id=vehicle.id,
                  gate_node=data.gate, request=request, details=exc.detail, commit=True)
        return {"granted": False, "gate_action": "HOLD", "reason": exc.detail}
    db.commit()
    db.refresh(session)
    return {"granted": True, "gate_action": "OPEN", "reason": "Entry recorded", "session": session_to_dict(db, session)}


@router.post("/exit", response_model=ExitResult, dependencies=[Depends(rate_limit("gate_exit", 120, 60))])
def gate_exit(data: ExitRequest, request: Request, db: Session = Depends(get_db),
              operator: Optional[User] = Depends(require_gate_actor)):
    return process_exit(db, data, request, operator)
