"""Exit-gate authorization. Used by physical gate controllers (X-Device-Key) and the
operator console. The GenAI assistant can never reach this code path."""
import secrets
from typing import Optional

from fastapi import Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import sign_payload, verify_secret
from app.models.delegation import DelegationAuthorization
from app.models.digital_token import DigitalParkingToken
from app.models.parking_session import ParkingSession
from app.models.parking_slot import ParkingSlot
from app.models.retrieval import RetrievalRequest
from app.models.user import User
from app.models.vehicle import Vehicle
from app.schemas.retrieval import ExitRequest
from app.services.audit import log_event
from app.services.billing import billing_state
from app.services.genai_boundary import AuthorizationSource, GenAIAuthorizationBoundary
from app.services.nonce_service import check_and_mark_nonce
from app.services.notify import notify
from app.services.parking import complete_session
from app.utils.time import utc_now


class ExitDenied(Exception):
    def __init__(self, reason: str, session: Optional[ParkingSession] = None):
        super().__init__(reason)
        self.reason = reason
        self.session = session


def parse_qr(qr_payload: str) -> tuple[str, str]:
    """QR format: SEC-<KIND>:<CODE>:<SESSION_CODE>:EXP-<ts>:SIG-<hmac>. Returns (kind, code)."""
    try:
        body, sig = qr_payload.rsplit(":SIG-", 1)
        kind, code = body.split(":", 2)[:2]
        if not kind.startswith("SEC-"):
            raise ValueError
        kind = kind[4:]
    except ValueError:
        raise ExitDenied("Malformed QR credential")
    if not secrets.compare_digest(sign_payload(body), sig):
        raise ExitDenied("QR signature invalid (forged or altered credential)")
    return kind, code


def build_qr(kind: str, code: str, session_code: str, expires_ts: int) -> str:
    body = f"SEC-{kind}:{code}:{session_code}:EXP-{expires_ts}"
    return f"{body}:SIG-{sign_payload(body)}"


def new_code(prefix: str) -> str:
    return f"{prefix}-{utc_now().year}-{secrets.token_hex(3).upper()}"


def retrieval_to_dict(db: Session, r: RetrievalRequest) -> dict:
    session = db.get(ParkingSession, r.session_id)
    vehicle = db.get(Vehicle, r.vehicle_id)
    user = db.get(User, r.user_id)
    slot = db.get(ParkingSlot, session.slot_id) if session else None
    delegation = db.get(DelegationAuthorization, r.delegation_id) if r.delegation_id else None
    return {
        "id": r.id, "request_code": r.request_code, "session_id": r.session_id,
        "session_code": session.session_code if session else None, "vehicle_id": r.vehicle_id,
        "vehicle_number": vehicle.vehicle_number if vehicle else None, "user_id": r.user_id,
        "user_name": user.full_name if user else None, "slot_code": slot.slot_code if slot else None,
        "method": r.method, "auth_status": r.auth_status, "payment_status": r.payment_status,
        "amount_due": r.amount_due or 0, "gate_status": r.gate_status, "gate_node": r.gate_node,
        "delegation_code": delegation.delegation_code if delegation else None, "notes": r.notes,
        "processed_at": r.processed_at, "created_at": r.created_at,
    }


def _resolve_token(db: Session, data: ExitRequest, expected_kind: str):
    code = data.token_code
    if data.qr_payload:
        kind, code = parse_qr(data.qr_payload)
        if kind not in ("TOKEN", "RECOVERY"):
            raise ExitDenied("QR is not a parking token")
    if not code:
        raise ExitDenied("Token code required")
    token = db.query(DigitalParkingToken).filter(DigitalParkingToken.token_code == code.strip().upper()).first()
    if not token:
        raise ExitDenied("Unknown token")
    session = db.get(ParkingSession, token.session_id)
    if token.kind != expected_kind:
        raise ExitDenied(f"Token is a {token.kind.lower()} credential, not {expected_kind.lower()}", session)
    if token.status != "ACTIVE":
        raise ExitDenied(f"Token is {token.status.lower()}", session)
    if utc_now() > token.valid_until:
        token.status = "EXPIRED"
        raise ExitDenied("Token expired", session)
    return session, token


def _resolve_delegation(db: Session, data: ExitRequest):
    code = data.delegation_code
    if data.qr_payload:
        kind, code = parse_qr(data.qr_payload)
        if kind != "DEL":
            raise ExitDenied("QR is not a delegation pass")
    if not code or not data.otp:
        raise ExitDenied("Delegation code and OTP required")
    d = db.query(DelegationAuthorization).filter(
        DelegationAuthorization.delegation_code == code.strip().upper()).first()
    if not d:
        raise ExitDenied("Unknown delegation pass")
    session = db.get(ParkingSession, d.session_id)
    now = utc_now()
    if d.status != "ACTIVE":
        raise ExitDenied(f"Delegation is {d.status.lower()}", session)
    if now < d.valid_from:
        raise ExitDenied("Delegation window has not started", session)
    if now > d.valid_until:
        d.status = "EXPIRED"
        raise ExitDenied("Delegation expired", session)
    if not verify_secret(data.otp.strip(), d.otp_hash):
        d.failed_attempts = (d.failed_attempts or 0) + 1
        if d.failed_attempts >= settings.OTP_MAX_ATTEMPTS:
            d.status = "LOCKED"
            notify(db, d.owner_id, "Delegation locked",
                   f"Pass {d.delegation_code} was locked after {d.failed_attempts} wrong OTP attempts.",
                   "Security", "security")
        raise ExitDenied(f"Invalid OTP ({d.failed_attempts}/{settings.OTP_MAX_ATTEMPTS} attempts)", session)
    return session, d


def _resolve_rfid(db: Session, data: ExitRequest):
    if not data.rfid_tag:
        raise ExitDenied("RFID tag required")
    vehicle = db.query(Vehicle).filter(Vehicle.rfid_tag == data.rfid_tag.strip().upper()).first()
    if not vehicle:
        raise ExitDenied("Unregistered RFID tag")
    if vehicle.rfid_status != "Active":
        raise ExitDenied(f"RFID tag not active ({vehicle.rfid_status})")
    session = db.query(ParkingSession).filter(ParkingSession.vehicle_id == vehicle.id,
                                              ParkingSession.status == "ACTIVE").first()
    if not session:
        raise ExitDenied("No active session for this vehicle")
    return session


def process_exit(db: Session, data: ExitRequest, request: Optional[Request], operator: Optional[User]) -> dict:
    source = AuthorizationSource.ADMIN_OVERRIDE if operator else AuthorizationSource.HARDWARE_EVENT
    GenAIAuthorizationBoundary.validate_action("release_vehicle", source)
    gate = data.gate
    credential = None
    try:
        if data.method in ("TOKEN", "RECOVERY"):
            session, credential = _resolve_token(db, data, "STANDARD" if data.method == "TOKEN" else "RECOVERY")
        elif data.method == "DELEGATION":
            session, credential = _resolve_delegation(db, data)
        else:
            session = _resolve_rfid(db, data)
        if session is None or session.status != "ACTIVE":
            raise ExitDenied("Session is not active", session)
    except ExitDenied as denied:
        s = denied.session
        log_event(db, "RETRIEVAL_REJECTED", action=f"EXIT_{data.method}", status="REJECTED",
                  user_id=s.user_id if s else None, vehicle_id=s.vehicle_id if s else None,
                  gate_node=gate, request=request, details=denied.reason)
        if s is not None and s.status == "ACTIVE":
            notify(db, s.user_id, "Exit attempt rejected",
                   f"A {data.method} exit attempt for {s.session_code} was rejected: {denied.reason}.",
                   "Security", "security")
        db.commit()
        return {"granted": False, "gate_action": "HOLD", "reason": denied.reason, "retrieval": None}

    now = utc_now()
    state = billing_state(db, session, now)
    retrieval = RetrievalRequest(
        request_code=new_code("RET"), session_id=session.id, vehicle_id=session.vehicle_id,
        user_id=session.user_id, method=data.method, auth_status="AUTHORIZED", gate_node=gate,
        payment_status="Paid" if state["amount_due"] <= 0 else "Pending", amount_due=state["amount_due"],
        gate_status="LOCKED", delegation_id=credential.id if data.method == "DELEGATION" else None,
        processed_by=operator.id if operator else None, processed_at=now, created_at=now,
    )
    db.add(retrieval)

    if state["amount_due"] > 0:
        retrieval.notes = f"Credential valid; awaiting payment of ₹{state['amount_due']:.2f}"
        log_event(db, "RETRIEVAL_PAYMENT_HOLD", action=f"EXIT_{data.method}", status="FAILED",
                  user_id=session.user_id, vehicle_id=session.vehicle_id, gate_node=gate, request=request,
                  details=f"{session.session_code}: ₹{state['amount_due']:.2f} outstanding")
        notify(db, session.user_id, "Payment required to exit",
               f"Pay ₹{state['amount_due']:.2f} for {session.session_code} to open the exit gate.", "Fee", "warning")
        db.commit()
        db.refresh(retrieval)
        return {"granted": False, "gate_action": "HOLD",
                "reason": f"Payment of ₹{state['amount_due']:.2f} due", "retrieval": retrieval_to_dict(db, retrieval)}

    # Single-use enforcement (replay protection) before releasing the vehicle.
    ref = credential.token_code if data.method in ("TOKEN", "RECOVERY") else (
        credential.delegation_code if data.method == "DELEGATION" else session.session_code)
    if not check_and_mark_nonce(db, f"EXIT:{data.method}:{ref}:{session.id}", f"{data.method}_USE", ref):
        db.rollback()
        return {"granted": False, "gate_action": "HOLD", "reason": "Credential already used (replay detected)",
                "retrieval": None}

    if data.method in ("TOKEN", "RECOVERY"):
        credential.status, credential.used_at = "USED", now
    elif data.method == "DELEGATION":
        credential.status, credential.completed_at = "COMPLETED", now
        notify(db, session.user_id, "Vehicle collected by delegate",
               f"{credential.delegatee_name} collected your vehicle using pass {credential.delegation_code}.",
               "Delegation", "warning")

    complete_session(db, session, data.method, gate)
    retrieval.gate_status = "OPENED"
    retrieval.notes = f"Released via {data.method}"
    log_event(db, "RETRIEVAL_AUTHORIZED", action=f"RETRIEVAL_{data.method}", user_id=session.user_id,
              vehicle_id=session.vehicle_id, gate_node=gate, request=request,
              details=f"{retrieval.request_code}: {session.session_code} released via {data.method}"
                      + (f" by operator {operator.email}" if operator else ""))
    db.commit()
    db.refresh(retrieval)
    return {"granted": True, "gate_action": "OPEN", "reason": "Authorized", "retrieval": retrieval_to_dict(db, retrieval)}
