import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.deps import get_current_user
from app.models.digital_token import DigitalParkingToken
from app.models.parking_session import ParkingSession
from app.models.parking_slot import ParkingSlot
from app.models.user import User
from app.models.vehicle import Vehicle
from app.schemas.token import TokenGenerate, TokenResponse
from app.services.audit import log_event
from app.services.exit_gate import build_qr
from app.services.notify import notify
from app.utils.time import utc_now

router = APIRouter()
TOKEN_TTL = timedelta(hours=24)


def token_to_dict(db: Session, t: DigitalParkingToken) -> dict:
    data = TokenResponse.model_validate(t).model_dump()
    session = db.get(ParkingSession, t.session_id)
    vehicle = db.get(Vehicle, t.vehicle_id)
    slot = db.get(ParkingSlot, session.slot_id) if session else None
    data.update(session_code=session.session_code if session else None,
                entry_time=session.entry_time if session else None,
                vehicle_number=vehicle.vehicle_number if vehicle else None,
                vehicle_model=vehicle.model if vehicle else None,
                slot_code=slot.slot_code if slot else None)
    if t.status == "ACTIVE" and utc_now() > t.valid_until:
        data["status"] = "EXPIRED"
    return data


def issue_token(db: Session, session: ParkingSession, kind: str, ttl: timedelta) -> DigitalParkingToken:
    """Issue a new credential for the session, revoking any previous active one."""
    db.query(DigitalParkingToken).filter(DigitalParkingToken.session_id == session.id,
                                         DigitalParkingToken.status == "ACTIVE").update({"status": "REVOKED"})
    code = f"DTK-{secrets.token_hex(4).upper()}-{secrets.token_hex(2).upper()}"
    valid_until = utc_now() + ttl
    token = DigitalParkingToken(
        token_code=code, kind=kind, session_id=session.id, vehicle_id=session.vehicle_id, user_id=session.user_id,
        status="ACTIVE", valid_until=valid_until, created_at=utc_now(),
        qr_payload=build_qr("TOKEN" if kind == "STANDARD" else "RECOVERY", code, session.session_code,
                            int(valid_until.timestamp())),
    )
    db.add(token)
    db.flush()
    return token


def _active_session(db: Session, session_id: int, user: User) -> ParkingSession:
    s = db.query(ParkingSession).filter(ParkingSession.id == session_id, ParkingSession.user_id == user.id).first()
    if not s:
        raise HTTPException(404, "Session not found")
    if s.status != "ACTIVE":
        raise HTTPException(400, "Session is no longer active")
    return s


@router.get("/session/{session_id}", response_model=TokenResponse)
def current_token(session_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Return the session's active token, issuing one if none exists yet."""
    session = _active_session(db, session_id, current_user)
    token = (db.query(DigitalParkingToken)
             .filter(DigitalParkingToken.session_id == session.id, DigitalParkingToken.status == "ACTIVE",
                     DigitalParkingToken.valid_until > utc_now())
             .order_by(DigitalParkingToken.id.desc()).first())
    if token is None:
        token = issue_token(db, session, "STANDARD", TOKEN_TTL)
        log_event(db, "DIGITAL_TOKEN_ISSUED", action="TOKEN_GENERATION", user_id=current_user.id,
                  vehicle_id=session.vehicle_id, gate_node="Core Session Manager",
                  details=f"Token {token.token_code} for {session.session_code}")
        db.commit()
    return token_to_dict(db, token)


@router.post("/generate", response_model=TokenResponse)
def regenerate_token(data: TokenGenerate, request: Request, db: Session = Depends(get_db),
                     current_user: User = Depends(get_current_user)):
    session = _active_session(db, data.session_id, current_user)
    token = issue_token(db, session, "STANDARD", TOKEN_TTL)
    log_event(db, "DIGITAL_TOKEN_ISSUED", action="TOKEN_REGENERATED", user_id=current_user.id,
              vehicle_id=session.vehicle_id, gate_node="Web Portal", request=request,
              details=f"Token {token.token_code} re-issued for {session.session_code}; previous tokens revoked")
    notify(db, current_user.id, "New parking token issued",
           f"A new QR token was issued for {session.session_code}. Older tokens no longer work.", "Token")
    db.commit()
    return token_to_dict(db, token)


@router.post("/{token_id}/revoke")
def revoke_token(token_id: int, request: Request, db: Session = Depends(get_db),
                 current_user: User = Depends(get_current_user)):
    token = db.query(DigitalParkingToken).filter(DigitalParkingToken.id == token_id,
                                                 DigitalParkingToken.user_id == current_user.id).first()
    if not token:
        raise HTTPException(404, "Token not found")
    if token.status != "ACTIVE":
        raise HTTPException(400, f"Token is already {token.status.lower()}")
    token.status = "REVOKED"
    log_event(db, "DIGITAL_TOKEN_REVOKED", action="TOKEN_REVOKE", user_id=current_user.id,
              vehicle_id=token.vehicle_id, gate_node="Web Portal", request=request, details=token.token_code)
    db.commit()
    return {"success": True}


@router.get("/my", response_model=list[TokenResponse])
def my_tokens(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    tokens = (db.query(DigitalParkingToken).filter(DigitalParkingToken.user_id == current_user.id)
              .order_by(DigitalParkingToken.id.desc()).limit(50).all())
    return [token_to_dict(db, t) for t in tokens]
