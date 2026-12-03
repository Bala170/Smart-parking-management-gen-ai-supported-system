import secrets

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.deps import get_current_user, require_admin
from app.models.parking_session import ParkingSession
from app.models.parking_slot import ParkingSlot
from app.models.user import User
from app.models.vehicle import Vehicle
from app.schemas.vehicle import AdminVehicleUpdate, VehicleCreate, VehicleResponse, VehicleUpdate
from app.services.audit import log_event
from app.services.notify import notify

router = APIRouter()


def vehicle_to_dict(db: Session, v: Vehicle) -> dict:
    data = VehicleResponse.model_validate(v).model_dump()
    slot = db.get(ParkingSlot, v.slot_id) if v.slot_id else None
    session = db.get(ParkingSession, v.active_session_id) if v.active_session_id else None
    owner = db.get(User, v.owner_id)
    data.update(slot_code=slot.slot_code if slot else None,
                active_session_code=session.session_code if session else None,
                owner_name=owner.full_name if owner else None, owner_phone=owner.phone if owner else None)
    return data


def _own_vehicle(db: Session, vehicle_id: int, user: User) -> Vehicle:
    v = db.query(Vehicle).filter(Vehicle.id == vehicle_id, Vehicle.owner_id == user.id).first()
    if not v:
        raise HTTPException(404, "Vehicle not found")
    return v


@router.get("", response_model=list[VehicleResponse])
def list_vehicles(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return [vehicle_to_dict(db, v) for v in
            db.query(Vehicle).filter(Vehicle.owner_id == current_user.id, ~Vehicle.vehicle_number.contains("#REMOVED-"))
            .order_by(Vehicle.id).all()]


@router.post("", response_model=VehicleResponse, status_code=201)
def create_vehicle(data: VehicleCreate, request: Request, db: Session = Depends(get_db),
                   current_user: User = Depends(get_current_user)):
    if db.query(Vehicle).filter(Vehicle.vehicle_number == data.vehicle_number).first():
        raise HTTPException(400, "This vehicle number is already registered")
    # An RFID tag is issued now; it becomes usable at gates once an operator verifies it.
    tag = f"RFID-{secrets.token_hex(2).upper()}-{secrets.token_hex(2).upper()}"
    v = Vehicle(**data.model_dump(), owner_id=current_user.id, rfid_tag=tag,
                rfid_status="Pending Verification", parking_status="Idle")
    db.add(v)
    db.flush()
    log_event(db, "VEHICLE_REGISTERED", action="VEHICLE_CREATE", user_id=current_user.id, vehicle_id=v.id,
              request=request, gate_node="Web Portal", details=f"{v.vehicle_number} registered, tag {tag}")
    db.commit()
    db.refresh(v)
    return vehicle_to_dict(db, v)


@router.patch("/{vehicle_id}", response_model=VehicleResponse)
def update_vehicle(vehicle_id: int, data: VehicleUpdate, db: Session = Depends(get_db),
                   current_user: User = Depends(get_current_user)):
    v = _own_vehicle(db, vehicle_id, current_user)
    for field, value in data.model_dump(exclude_unset=True, exclude_none=True).items():
        setattr(v, field, value)
    db.commit()
    db.refresh(v)
    return vehicle_to_dict(db, v)


@router.delete("/{vehicle_id}")
def delete_vehicle(vehicle_id: int, request: Request, db: Session = Depends(get_db),
                   current_user: User = Depends(get_current_user)):
    v = _own_vehicle(db, vehicle_id, current_user)
    if v.parking_status == "Parked":
        raise HTTPException(409, "Vehicle is currently parked; exit before removing it")
    if db.query(ParkingSession).filter(ParkingSession.vehicle_id == v.id).first():
        # Keep history intact: deactivate instead of deleting.
        v.rfid_status = "Inactive"
        v.vehicle_number = f"{v.vehicle_number}#REMOVED-{v.id}"
        v.rfid_tag = None
    else:
        db.delete(v)
    log_event(db, "VEHICLE_REMOVED", action="VEHICLE_DELETE", user_id=current_user.id, request=request,
              gate_node="Web Portal", details=f"Vehicle #{vehicle_id} removed")
    db.commit()
    return {"success": True}


# ---- Admin ----
admin_router = APIRouter()


@admin_router.get("", response_model=list[VehicleResponse])
def admin_list_vehicles(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return [vehicle_to_dict(db, v) for v in db.query(Vehicle).order_by(Vehicle.id).all()
            if "#REMOVED-" not in v.vehicle_number]


@admin_router.patch("/{vehicle_id}", response_model=VehicleResponse)
def admin_update_vehicle(vehicle_id: int, data: AdminVehicleUpdate, request: Request,
                         db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    v = db.get(Vehicle, vehicle_id)
    if not v:
        raise HTTPException(404, "Vehicle not found")
    changes = data.model_dump(exclude_unset=True, exclude_none=True)
    if "rfid_tag" in changes:
        changes["rfid_tag"] = changes["rfid_tag"].strip().upper()
        clash = db.query(Vehicle).filter(Vehicle.rfid_tag == changes["rfid_tag"], Vehicle.id != v.id).first()
        if clash:
            raise HTTPException(400, "RFID tag already assigned to another vehicle")
    for field, value in changes.items():
        setattr(v, field, value)
    if changes.get("rfid_status") == "Active":
        notify(db, v.owner_id, "RFID tag verified",
               f"Tag {v.rfid_tag} for {v.vehicle_number} is now active at all gates.", "Security", "success")
    log_event(db, "VEHICLE_UPDATED", action="ADMIN_VEHICLE_UPDATE", user_id=v.owner_id, vehicle_id=v.id,
              request=request, gate_node="Admin Console", details=f"{admin.email} set {changes}")
    db.commit()
    db.refresh(v)
    return vehicle_to_dict(db, v)
