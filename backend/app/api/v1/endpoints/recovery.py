"""Lost-token recovery: identify by plate + registered phone, verify an SMS OTP, receive a
single-use recovery credential. The OTP is never returned to the client in production."""
import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import get_db
from app.core.rate_limit import rate_limit
from app.core.security import generate_otp, hash_secret, verify_secret
from app.models.otp import OtpChallenge
from app.models.parking_session import ParkingSession
from app.models.parking_slot import ParkingSlot
from app.models.user import User
from app.models.vehicle import Vehicle
from app.schemas.recovery import RecoveryCredential, RecoveryRequest, RecoveryRequestResponse, RecoveryVerify
from app.schemas.user import normalize_phone
from app.schemas.vehicle import normalize_plate
from app.services.audit import log_event
from app.services.notify import notify
from app.services.sms import mask_phone, send_sms
from app.api.v1.endpoints.tokens import issue_token
from app.utils.time import utc_now

router = APIRouter()
GENERIC_FAIL = "No active parking session matches this vehicle number and registered mobile"


@router.post("/request", response_model=RecoveryRequestResponse,
             dependencies=[Depends(rate_limit("recovery_request", 5, 900))])
def request_recovery(data: RecoveryRequest, request: Request, db: Session = Depends(get_db)):
    try:
        plate, phone = normalize_plate(data.vehicle_number), normalize_phone(data.phone)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    vehicle = db.query(Vehicle).filter(Vehicle.vehicle_number == plate).first()
    owner = db.get(User, vehicle.owner_id) if vehicle else None
    session = (db.query(ParkingSession).filter(ParkingSession.vehicle_id == vehicle.id,
                                               ParkingSession.status == "ACTIVE").first() if vehicle else None)
    # Same message for every failure so the endpoint cannot be used to probe plates/phones.
    if not vehicle or not owner or not session or (owner.phone or "")[-10:] != (phone or "")[-10:]:
        log_event(db, "RECOVERY_IDENTIFY_FAILED", action="RECOVERY_REQUEST", status="FAILED",
                  vehicle_id=vehicle.id if vehicle else None, request=request, gate_node="Web Portal (Recovery)",
                  details=f"Identify failed for {plate}", commit=True)
        raise HTTPException(404, GENERIC_FAIL)

    now = utc_now()
    otp = generate_otp()
    challenge = OtpChallenge(
        challenge_code=f"RECOV-{secrets.token_hex(4).upper()}", purpose="RECOVERY", user_id=owner.id,
        vehicle_id=vehicle.id, session_id=session.id, otp_hash=hash_secret(otp),
        expires_at=now + timedelta(minutes=settings.OTP_TTL_MINUTES), created_at=now)
    db.add(challenge)
    send_sms(owner.phone, f"Parkwise: your recovery OTP for {plate} is {otp}. Valid {settings.OTP_TTL_MINUTES} min. "
                          "Do not share it.")
    log_event(db, "LOST_TOKEN_RECOVERY", action="RECOVERY_REQUEST", user_id=owner.id, vehicle_id=vehicle.id,
              request=request, gate_node="Web Portal (Recovery)",
              details=f"{challenge.challenge_code}: OTP sent to {mask_phone(owner.phone)}")
    notify(db, owner.id, "Recovery requested",
           f"A lost-token recovery was started for {plate}. If this wasn't you, contact the operator.",
           "Security", "security")
    db.commit()
    slot = db.get(ParkingSlot, session.slot_id)
    return {
        "recovery_id": challenge.challenge_code, "masked_phone": mask_phone(owner.phone),
        "session_code": session.session_code, "slot_code": slot.slot_code if slot else None,
        "vehicle_number": plate, "expires_at": challenge.expires_at,
        "message": f"OTP sent to {mask_phone(owner.phone)}",
        "dev_otp": otp if settings.EXPOSE_DEV_OTP else None,
    }


@router.post("/verify", response_model=RecoveryCredential,
             dependencies=[Depends(rate_limit("recovery_verify", 20, 900))])
def verify_recovery(data: RecoveryVerify, request: Request, db: Session = Depends(get_db)):
    challenge = db.query(OtpChallenge).filter(OtpChallenge.challenge_code == data.recovery_id.strip().upper(),
                                              OtpChallenge.purpose == "RECOVERY").first()
    now = utc_now()
    if not challenge or challenge.consumed_at is not None:
        raise HTTPException(400, "Recovery request not found or already used. Start again.")
    if now > challenge.expires_at:
        raise HTTPException(400, "OTP expired. Request a new one.")
    if challenge.attempts >= settings.OTP_MAX_ATTEMPTS:
        raise HTTPException(429, "Too many wrong attempts. Request a new OTP.")
    if not verify_secret(data.otp.strip(), challenge.otp_hash):
        challenge.attempts += 1
        remaining = settings.OTP_MAX_ATTEMPTS - challenge.attempts
        log_event(db, "OTP_AUTH_FAILED", action="OTP_AUTH_FAILED", status="FAILED", user_id=challenge.user_id,
                  vehicle_id=challenge.vehicle_id, request=request, gate_node="Web Portal (Recovery)",
                  details=f"{challenge.challenge_code}: wrong OTP ({challenge.attempts}/{settings.OTP_MAX_ATTEMPTS})")
        db.commit()
        raise HTTPException(400, f"Incorrect OTP. {max(remaining, 0)} attempt(s) left.")

    session = db.get(ParkingSession, challenge.session_id)
    if not session or session.status != "ACTIVE":
        raise HTTPException(400, "The parking session is no longer active")
    challenge.consumed_at = now
    token = issue_token(db, session, "RECOVERY", timedelta(minutes=settings.RECOVERY_TOKEN_TTL_MINUTES))
    vehicle = db.get(Vehicle, session.vehicle_id)
    slot = db.get(ParkingSlot, session.slot_id)
    log_event(db, "OTP_VERIFICATION", action="OTP_AUTH", user_id=challenge.user_id, vehicle_id=session.vehicle_id,
              request=request, gate_node="Web Portal (Recovery)",
              details=f"{challenge.challenge_code}: verified; recovery credential {token.token_code} issued, old tokens revoked")
    notify(db, challenge.user_id, "Recovery credential issued",
           f"A single-use recovery pass for {vehicle.vehicle_number} is valid for "
           f"{settings.RECOVERY_TOKEN_TTL_MINUTES} minutes. Previous tokens were revoked.", "Token", "warning")
    db.commit()
    return {
        "token_code": token.token_code, "qr_payload": token.qr_payload, "valid_until": token.valid_until,
        "valid_minutes": settings.RECOVERY_TOKEN_TTL_MINUTES, "session_code": session.session_code,
        "vehicle_number": vehicle.vehicle_number, "vehicle_model": vehicle.model,
        "slot_code": slot.slot_code if slot else None,
    }
