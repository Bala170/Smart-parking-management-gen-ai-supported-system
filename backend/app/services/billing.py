import math
from datetime import datetime, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.parking_session import ParkingSession
from app.models.payment import Payment
from app.utils.time import utc_now


def tariff_for(slot_type: str | None) -> float:
    return settings.TARIFFS.get(slot_type or "", settings.DEFAULT_TARIFF)


def duration_minutes(entry: datetime, until: datetime) -> int:
    return max(0, int((until - entry).total_seconds() // 60))


def compute_fee(entry: datetime, until: datetime, hourly_rate: float) -> float:
    """Per started hour, minimum one hour."""
    hours = max(1, math.ceil(duration_minutes(entry, until) / 60)) if until > entry else 1
    return round(hours * hourly_rate, 2)


def amount_paid(db: Session, session_id: int) -> float:
    total = db.query(func.coalesce(func.sum(Payment.amount), 0.0)).filter(
        Payment.session_id == session_id, Payment.status == "SUCCESS").scalar()
    return round(float(total or 0), 2)


def last_payment_time(db: Session, session_id: int):
    return db.query(func.max(Payment.paid_at)).filter(
        Payment.session_id == session_id, Payment.status == "SUCCESS").scalar()


def billing_state(db: Session, session: ParkingSession, now: datetime | None = None) -> dict:
    now = now or utc_now()
    until = session.exit_time or now
    fee = compute_fee(session.entry_time, until, session.hourly_rate)
    paid = amount_paid(db, session.id)
    effective_fee = fee
    last_paid = last_payment_time(db, session.id)
    # Grace window: after paying, the driver has PAYMENT_GRACE_MINUTES to leave
    # without being billed for a newly started hour.
    if session.exit_time is None and last_paid and now - last_paid <= timedelta(minutes=settings.PAYMENT_GRACE_MINUTES):
        effective_fee = min(fee, max(paid, compute_fee(session.entry_time, last_paid, session.hourly_rate)))
    due = round(max(0.0, effective_fee - paid), 2)
    return {
        "duration_minutes": duration_minutes(session.entry_time, until),
        "hourly_rate": session.hourly_rate,
        "current_fee": fee,
        "amount_paid": paid,
        "amount_due": due,
    }
