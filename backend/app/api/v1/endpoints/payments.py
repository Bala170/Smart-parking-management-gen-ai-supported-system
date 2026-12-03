import secrets

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.rate_limit import rate_limit
from app.deps import get_current_user, require_admin
from app.models.parking_session import ParkingSession
from app.models.payment import Payment
from app.models.user import User
from app.models.vehicle import Vehicle
from app.schemas.payment import PaymentCreate, PaymentResponse
from app.services.audit import log_event
from app.services.billing import billing_state
from app.services.notify import notify
from app.utils.time import utc_now

router = APIRouter()


def payment_to_dict(db: Session, p: Payment) -> dict:
    data = PaymentResponse.model_validate(p).model_dump()
    session = db.get(ParkingSession, p.session_id)
    vehicle = db.get(Vehicle, p.vehicle_id)
    user = db.get(User, p.user_id)
    data.update(session_code=session.session_code if session else None,
                vehicle_number=vehicle.vehicle_number if vehicle else None,
                user_name=user.full_name if user else None)
    return data


def settle(db: Session, session: ParkingSession, method: str, request: Request, actor: User) -> Payment:
    """Charge the outstanding amount, computed on the server from the tariff and duration."""
    state = billing_state(db, session)
    if state["amount_due"] <= 0:
        raise HTTPException(400, "Nothing is due for this session")
    now = utc_now()
    # Payment gateway hand-off point: replace this block with a Razorpay/Stripe order +
    # webhook confirmation for live money. Until then payments settle immediately.
    payment = Payment(
        txn_code=f"TXN-{now.year}-{secrets.token_hex(4).upper()}", session_id=session.id, user_id=session.user_id,
        vehicle_id=session.vehicle_id, amount=state["amount_due"], method=method, status="SUCCESS",
        receipt_no=f"RCP-{secrets.token_hex(3).upper()}-{method[0]}", paid_at=now, created_at=now,
    )
    db.add(payment)
    session.payment_status = "Paid"
    session.current_fee = state["current_fee"]
    log_event(db, "PAYMENT_COMPLETED", action="PAYMENT_PROCESSING", user_id=session.user_id,
              vehicle_id=session.vehicle_id, gate_node="Payment Service" if actor.role != "admin" else "Admin Console",
              request=request, details=f"{payment.txn_code}: ₹{payment.amount:.2f} via {method} for {session.session_code}"
                                       + (f" recorded by {actor.email}" if actor.id != session.user_id else ""))
    notify(db, session.user_id, "Payment received",
           f"₹{payment.amount:.2f} paid for {session.session_code} ({method}). Receipt {payment.receipt_no}.",
           "Fee", "success")
    return payment


@router.post("", response_model=PaymentResponse, status_code=201, dependencies=[Depends(rate_limit("pay", 20, 60))])
def create_payment(data: PaymentCreate, request: Request, db: Session = Depends(get_db),
                   current_user: User = Depends(get_current_user)):
    session = db.query(ParkingSession).filter(ParkingSession.id == data.session_id,
                                              ParkingSession.user_id == current_user.id).first()
    if not session:
        raise HTTPException(404, "Session not found")
    payment = settle(db, session, data.method, request, current_user)
    db.commit()
    db.refresh(payment)
    return payment_to_dict(db, payment)


@router.get("/my", response_model=list[PaymentResponse])
def my_payments(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rows = db.query(Payment).filter(Payment.user_id == current_user.id).order_by(Payment.id.desc()).all()
    return [payment_to_dict(db, p) for p in rows]


# ---- Admin ----
admin_router = APIRouter()


@admin_router.get("", response_model=list[PaymentResponse])
def admin_payments(limit: int = 200, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    rows = db.query(Payment).order_by(Payment.id.desc()).limit(min(max(limit, 1), 1000)).all()
    return [payment_to_dict(db, p) for p in rows]


@admin_router.post("/sessions/{session_id}/cash", response_model=PaymentResponse, status_code=201)
def record_cash(session_id: int, request: Request, db: Session = Depends(get_db),
                admin: User = Depends(require_admin)):
    """Operator records a cash/counter payment at the gate (e.g. for a delegate pickup)."""
    session = db.get(ParkingSession, session_id)
    if not session:
        raise HTTPException(404, "Session not found")
    payment = settle(db, session, "CASH", request, admin)
    db.commit()
    db.refresh(payment)
    return payment_to_dict(db, payment)
