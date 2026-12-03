import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.rate_limit import rate_limit
from app.core.security import generate_otp, hash_secret
from app.deps import get_current_user, require_admin
from app.models.delegation import DelegationAuthorization
from app.models.parking_session import ParkingSession
from app.models.parking_slot import ParkingSlot
from app.models.user import User
from app.models.vehicle import Vehicle
from app.schemas.delegation import DelegationCreate, DelegationResponse
from app.services.audit import log_event
from app.services.exit_gate import build_qr
from app.services.notify import notify
from app.services.sms import send_sms
from app.utils.time import utc_now

router = APIRouter()


def delegation_to_dict(db: Session, d: DelegationAuthorization, otp: str | None = None) -> dict:
    session = db.get(ParkingSession, d.session_id)
    vehicle = db.get(Vehicle, d.vehicle_id)
    owner = db.get(User, d.owner_id)
    slot = db.get(ParkingSlot, session.slot_id) if session else None
    status = d.status
    if status == "ACTIVE" and utc_now() > d.valid_until:
        status = "EXPIRED"
    return {
        "id": d.id, "delegation_code": d.delegation_code, "session_id": d.session_id,
        "session_code": session.session_code if session else None, "vehicle_id": d.vehicle_id,
        "vehicle_number": vehicle.vehicle_number if vehicle else None, "vehicle_model": vehicle.model if vehicle else None,
        "slot_code": slot.slot_code if slot else None, "owner_id": d.owner_id,
        "owner_name": owner.full_name if owner else None, "owner_phone": owner.phone if owner else None,
        "delegatee_name": d.delegatee_name, "delegatee_phone": d.delegatee_phone, "relation": d.relation,
        "valid_from": d.valid_from, "valid_until": d.valid_until, "purpose": d.purpose, "status": status,
        "failed_attempts": d.failed_attempts or 0, "qr_payload": d.qr_payload, "created_at": d.created_at,
        "revoked_at": d.revoked_at, "completed_at": d.completed_at, "otp": otp,
    }


@router.post("", response_model=DelegationResponse, status_code=201,
             dependencies=[Depends(rate_limit("delegation", 20, 3600))])
def create_delegation(data: DelegationCreate, request: Request, db: Session = Depends(get_db),
                      current_user: User = Depends(get_current_user)):
    session = db.query(ParkingSession).filter(ParkingSession.id == data.session_id,
                                              ParkingSession.user_id == current_user.id).first()
    if not session:
        raise HTTPException(404, "Session not found")
    if session.status != "ACTIVE":
        raise HTTPException(400, "Session is not active")
    # One live pass per session: issuing a new one revokes the previous pass.
    db.query(DelegationAuthorization).filter(DelegationAuthorization.session_id == session.id,
                                             DelegationAuthorization.status == "ACTIVE").update(
        {"status": "REVOKED", "revoked_at": utc_now()})
    vehicle = db.get(Vehicle, session.vehicle_id)
    now = utc_now()
    valid_until = now + timedelta(minutes=data.valid_minutes)
    code = f"DEL-{now.year}-{secrets.token_hex(3).upper()}"
    otp = generate_otp()
    d = DelegationAuthorization(
        delegation_code=code, session_id=session.id, vehicle_id=session.vehicle_id, owner_id=current_user.id,
        delegatee_name=data.delegatee_name.strip(), delegatee_phone=data.delegatee_phone, relation=data.relation,
        valid_from=now, valid_until=valid_until, purpose=data.purpose, status="ACTIVE", otp_hash=hash_secret(otp),
        failed_attempts=0, created_at=now,
        qr_payload=build_qr("DEL", code, session.session_code, int(valid_until.timestamp())),
    )
    db.add(d)
    db.flush()
    send_sms(d.delegatee_phone, f"Parkwise: {current_user.full_name} authorised you to collect {vehicle.vehicle_number}. "
                                f"Pass {code}. The owner will share your OTP.")
    log_event(db, "DELEGATION_CREATED", action="DELEGATION_CREATE", user_id=current_user.id, vehicle_id=vehicle.id,
              request=request, gate_node="Web Portal",
              details=f"{code} for {d.delegatee_name} ({d.delegatee_phone}), valid {data.valid_minutes} min")
    notify(db, current_user.id, "Delegated pickup created",
           f"{d.delegatee_name} can collect {vehicle.vehicle_number} until the pass expires.", "Delegation", "warning")
    db.commit()
    db.refresh(d)
    return delegation_to_dict(db, d, otp=otp)


@router.get("/my", response_model=list[DelegationResponse])
def my_delegations(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rows = (db.query(DelegationAuthorization).filter(DelegationAuthorization.owner_id == current_user.id)
            .order_by(DelegationAuthorization.id.desc()).all())
    return [delegation_to_dict(db, d) for d in rows]


def _revoke(db: Session, d: DelegationAuthorization, actor: User, request: Request) -> None:
    if d.status != "ACTIVE":
        raise HTTPException(400, f"Delegation is already {d.status.lower()}")
    d.status, d.revoked_at = "REVOKED", utc_now()
    log_event(db, "DELEGATION_REVOKED", action="DELEGATION_REVOKE", user_id=d.owner_id, vehicle_id=d.vehicle_id,
              request=request, gate_node="Admin Console" if actor.role == "admin" else "Web Portal",
              details=f"{d.delegation_code} revoked by {actor.email}")
    if actor.id != d.owner_id:
        notify(db, d.owner_id, "Delegation revoked by operator",
               f"Pass {d.delegation_code} was revoked by the parking operator.", "Delegation", "security")
    db.commit()


@router.post("/{delegation_id}/revoke")
def revoke_delegation(delegation_id: int, request: Request, db: Session = Depends(get_db),
                      current_user: User = Depends(get_current_user)):
    d = db.query(DelegationAuthorization).filter(DelegationAuthorization.id == delegation_id,
                                                 DelegationAuthorization.owner_id == current_user.id).first()
    if not d:
        raise HTTPException(404, "Delegation not found")
    _revoke(db, d, current_user, request)
    return {"success": True}


# ---- Admin ----
admin_router = APIRouter()


@admin_router.get("", response_model=list[DelegationResponse])
def admin_delegations(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    rows = db.query(DelegationAuthorization).order_by(DelegationAuthorization.id.desc()).limit(500).all()
    return [delegation_to_dict(db, d) for d in rows]


@admin_router.post("/{delegation_id}/revoke")
def admin_revoke(delegation_id: int, request: Request, db: Session = Depends(get_db),
                 admin: User = Depends(require_admin)):
    d = db.get(DelegationAuthorization, delegation_id)
    if not d:
        raise HTTPException(404, "Delegation not found")
    _revoke(db, d, admin, request)
    return {"success": True}
