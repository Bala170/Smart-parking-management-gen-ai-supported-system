from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.deps import get_current_user
from app.models.parking_session import ParkingSession
from app.models.parking_slot import ParkingSlot
from app.models.user import User
from app.models.vehicle import Vehicle
from app.schemas.parking_session import FeeResponse, SessionCreate, SessionResponse
from app.services.billing import billing_state
from app.services.parking import session_to_dict, start_session

router = APIRouter()


def _own_session(db: Session, session_id: int, user: User) -> ParkingSession:
    s = db.query(ParkingSession).filter(ParkingSession.id == session_id, ParkingSession.user_id == user.id).first()
    if not s:
        raise HTTPException(404, "Session not found")
    return s


@router.post("", response_model=SessionResponse, status_code=201)
def create_session(data: SessionCreate, request: Request, db: Session = Depends(get_db),
                   current_user: User = Depends(get_current_user)):
    """Driver checks in from the portal (e.g. a QR at the entrance). Gate hardware uses /gate/entry."""
    vehicle = db.query(Vehicle).filter(Vehicle.id == data.vehicle_id, Vehicle.owner_id == current_user.id).first()
    if not vehicle or "#REMOVED-" in vehicle.vehicle_number:
        raise HTTPException(404, "Vehicle not found")
    slot = None
    if data.slot_id is not None:
        slot = db.query(ParkingSlot).filter(ParkingSlot.id == data.slot_id).with_for_update().first()
        if not slot:
            raise HTTPException(404, "Slot not found")
    session = start_session(db, vehicle, slot, data.entry_gate, source="PORTAL", request=request)
    db.commit()
    db.refresh(session)
    return session_to_dict(db, session)


@router.get("/my", response_model=list[SessionResponse])
def my_sessions(status: Optional[str] = None, db: Session = Depends(get_db),
                current_user: User = Depends(get_current_user)):
    q = db.query(ParkingSession).filter(ParkingSession.user_id == current_user.id)
    if status:
        q = q.filter(ParkingSession.status == status.upper())
    return [session_to_dict(db, s) for s in q.order_by(ParkingSession.entry_time.desc()).all()]


@router.get("/active", response_model=list[SessionResponse])
def my_active_sessions(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    q = db.query(ParkingSession).filter(ParkingSession.user_id == current_user.id, ParkingSession.status == "ACTIVE")
    return [session_to_dict(db, s) for s in q.order_by(ParkingSession.entry_time.desc()).all()]


@router.get("/{session_id}", response_model=SessionResponse)
def get_session(session_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return session_to_dict(db, _own_session(db, session_id, current_user))


@router.get("/{session_id}/fee", response_model=FeeResponse)
def get_fee(session_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return billing_state(db, _own_session(db, session_id, current_user))
