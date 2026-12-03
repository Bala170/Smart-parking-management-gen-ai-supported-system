from datetime import datetime, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import get_db
from app.deps import require_admin
from app.models.audit import AuditEvent
from app.models.delegation import DelegationAuthorization
from app.models.parking_session import ParkingSession
from app.models.parking_slot import ParkingSlot
from app.models.payment import Payment
from app.models.retrieval import RetrievalRequest
from app.models.user import User
from app.models.vehicle import Vehicle
from app.schemas.admin import AdminKPIs
from app.schemas.parking_session import SessionResponse
from app.services.monitoring import monitoring_summary
from app.services.parking import session_to_dict
from app.utils.time import utc_now

router = APIRouter(dependencies=[Depends(require_admin)])


def _day_start(now: datetime) -> datetime:
    return datetime.combine(now.date(), datetime.min.time())


@router.get("/stats", response_model=AdminKPIs)
def admin_stats(db: Session = Depends(get_db)):
    now = utc_now()
    today = _day_start(now)
    slot_counts = dict(db.query(ParkingSlot.status, func.count(ParkingSlot.id)).group_by(ParkingSlot.status).all())
    monitoring = monitoring_summary(db)
    return AdminKPIs(
        total_vehicles_registered=db.query(Vehicle).filter(~Vehicle.vehicle_number.contains("#REMOVED-")).count(),
        total_users=db.query(User).count(),
        active_parking_sessions=db.query(ParkingSession).filter(ParkingSession.status == "ACTIVE").count(),
        total_slots=sum(slot_counts.values()),
        available_slots=slot_counts.get("AVAILABLE", 0), occupied_slots=slot_counts.get("OCCUPIED", 0),
        reserved_slots=slot_counts.get("RESERVED", 0), maintenance_slots=slot_counts.get("MAINTENANCE", 0),
        today_revenue=round(float(db.query(func.coalesce(func.sum(Payment.amount), 0.0))
                                  .filter(Payment.paid_at >= today, Payment.status == "SUCCESS").scalar() or 0), 2),
        active_delegations=db.query(DelegationAuthorization).filter(DelegationAuthorization.status == "ACTIVE",
                                                                    DelegationAuthorization.valid_until > now).count(),
        recovery_requests_today=db.query(AuditEvent).filter(AuditEvent.event == "LOST_TOKEN_RECOVERY",
                                                            AuditEvent.timestamp >= today).count(),
        security_alerts_active=db.query(AuditEvent).filter(AuditEvent.status.in_(["REJECTED", "FAILED"]),
                                                           AuditEvent.timestamp >= now - timedelta(hours=24)).count(),
        pending_retrievals=db.query(RetrievalRequest).filter(RetrievalRequest.gate_status == "LOCKED",
                                                             RetrievalRequest.auth_status != "REJECTED").count(),
        online_cameras=monitoring["online_cameras"], total_cameras=monitoring["total_cameras"],
    )


@router.get("/occupancy-trend")
def occupancy_trend(hours: int = 12, db: Session = Depends(get_db)):
    """Occupied slot count at the top of each of the last N hours, reconstructed from sessions."""
    now = utc_now()
    total = db.query(ParkingSlot).count()
    start = now.replace(minute=0, second=0, microsecond=0) - timedelta(hours=max(1, min(hours, 48)) - 1)
    sessions = db.query(ParkingSession.entry_time, ParkingSession.exit_time).filter(
        (ParkingSession.exit_time.is_(None)) | (ParkingSession.exit_time >= start)).all()
    points = []
    t = start
    while t <= now:
        probe = min(t + timedelta(minutes=59), now)
        occupied = sum(1 for entry, exit_ in sessions if entry <= probe and (exit_ is None or exit_ > t))
        points.append({"time": t.isoformat() + "Z", "occupied": occupied, "available": max(total - occupied, 0)})
        t += timedelta(hours=1)
    return points


@router.get("/revenue-trend")
def revenue_trend(days: int = 7, db: Session = Depends(get_db)):
    today = _day_start(utc_now())
    out = []
    for i in range(max(1, min(days, 31)) - 1, -1, -1):
        day = today - timedelta(days=i)
        total = db.query(func.coalesce(func.sum(Payment.amount), 0.0)).filter(
            Payment.status == "SUCCESS", Payment.paid_at >= day, Payment.paid_at < day + timedelta(days=1)).scalar()
        out.append({"date": day.date().isoformat(), "revenue": round(float(total or 0), 2)})
    return out


@router.get("/retrieval-stats")
def retrieval_stats(db: Session = Depends(get_db)):
    rows = db.query(ParkingSession.retrieval_method, func.count(ParkingSession.id)).filter(
        ParkingSession.status == "COMPLETED").group_by(ParkingSession.retrieval_method).all()
    return [{"method": m or "UNKNOWN", "count": c} for m, c in rows]


@router.get("/active-sessions", response_model=list[SessionResponse])
def admin_active_sessions(db: Session = Depends(get_db)):
    rows = db.query(ParkingSession).filter(ParkingSession.status == "ACTIVE").order_by(ParkingSession.entry_time).all()
    return [session_to_dict(db, s) for s in rows]


@router.get("/tariffs")
def tariffs():
    return {"tariffs": settings.TARIFFS, "billing": "Per started hour, minimum one hour",
            "grace_minutes_after_payment": settings.PAYMENT_GRACE_MINUTES}
