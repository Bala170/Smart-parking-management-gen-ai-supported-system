from datetime import date, datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.deps import require_admin
from app.models.audit import AuditEvent
from app.models.user import User
from app.models.vehicle import Vehicle
from app.schemas.admin import AuditResponse
from app.utils.time import utc_now

router = APIRouter(dependencies=[Depends(require_admin)])


@router.get("", response_model=list[AuditResponse])
def list_audit_logs(event: Optional[str] = None, status: Optional[str] = None, search: Optional[str] = None,
                    start_date: Optional[date] = None, end_date: Optional[date] = None,
                    limit: int = 200, offset: int = 0, db: Session = Depends(get_db)):
    q = (db.query(AuditEvent, User.full_name, Vehicle.vehicle_number)
         .outerjoin(User, User.id == AuditEvent.user_id).outerjoin(Vehicle, Vehicle.id == AuditEvent.vehicle_id))
    if event:
        q = q.filter(AuditEvent.event.ilike(f"%{event}%"))
    if status:
        q = q.filter(AuditEvent.status == status.upper())
    if search:
        like = f"%{search}%"
        q = q.filter(or_(AuditEvent.event.ilike(like), AuditEvent.details.ilike(like), AuditEvent.action.ilike(like),
                         User.full_name.ilike(like), Vehicle.vehicle_number.ilike(like)))
    if start_date:
        q = q.filter(AuditEvent.timestamp >= datetime.combine(start_date, datetime.min.time()))
    if end_date:
        q = q.filter(AuditEvent.timestamp < datetime.combine(end_date, datetime.min.time()) + timedelta(days=1))
    rows = q.order_by(AuditEvent.id.desc()).offset(max(offset, 0)).limit(min(max(limit, 1), 1000)).all()
    out = []
    for e, name, plate in rows:
        out.append({"id": e.id, "timestamp": e.timestamp, "event": e.event, "user_id": e.user_id, "user_name": name,
                    "vehicle_id": e.vehicle_id, "vehicle_number": plate, "action": e.action, "status": e.status,
                    "ip_address": e.ip_address, "gate_node": e.gate_node, "details": e.details})
    return out


@router.get("/stats")
def audit_stats(db: Session = Depends(get_db)):
    now = utc_now()
    since = now - timedelta(hours=24)
    by_event = db.query(AuditEvent.event, func.count(AuditEvent.id)).filter(AuditEvent.timestamp >= since) \
        .group_by(AuditEvent.event).all()
    return {
        "total_events": db.query(AuditEvent).count(),
        "last_24h": db.query(AuditEvent).filter(AuditEvent.timestamp >= since).count(),
        "failed_24h": db.query(AuditEvent).filter(AuditEvent.status == "FAILED", AuditEvent.timestamp >= since).count(),
        "rejected_24h": db.query(AuditEvent).filter(AuditEvent.status == "REJECTED", AuditEvent.timestamp >= since).count(),
        "by_event_24h": [{"event": e, "count": c} for e, c in by_event],
    }
