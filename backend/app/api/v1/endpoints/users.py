from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.deps import require_admin
from app.models.parking_session import ParkingSession
from app.models.user import User
from app.models.vehicle import Vehicle
from app.schemas.user import AdminUserResponse, AdminUserUpdate
from app.services.audit import log_event

router = APIRouter()


def _to_admin(db: Session, user: User) -> dict:
    data = AdminUserResponse.model_validate(user).model_dump()
    data["vehicle_count"] = db.query(func.count(Vehicle.id)).filter(Vehicle.owner_id == user.id).scalar()
    data["session_count"] = db.query(func.count(ParkingSession.id)).filter(ParkingSession.user_id == user.id).scalar()
    return data


@router.get("", response_model=list[AdminUserResponse])
def list_users(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return [_to_admin(db, u) for u in db.query(User).order_by(User.id).all()]


@router.patch("/{user_id}", response_model=AdminUserResponse)
def update_user(user_id: int, data: AdminUserUpdate, request: Request, db: Session = Depends(get_db),
                admin: User = Depends(require_admin)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found")
    if user.id == admin.id and (data.is_active is False or data.role == "user"):
        raise HTTPException(400, "You cannot disable or demote your own account")
    changes = data.model_dump(exclude_unset=True, exclude_none=True)
    for field, value in changes.items():
        setattr(user, field, value)
    log_event(db, "USER_UPDATED", action="ADMIN_USER_UPDATE", user_id=user.id, request=request,
              gate_node="Admin Console", details=f"{admin.email} set {changes} on {user.email}")
    db.commit()
    db.refresh(user)
    return _to_admin(db, user)
