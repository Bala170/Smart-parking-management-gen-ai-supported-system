from typing import Optional

from fastapi import Request
from sqlalchemy.orm import Session

from app.models.audit import AuditEvent
from app.utils.time import utc_now


def client_ip(request: Optional[Request]) -> Optional[str]:
    if request is None:
        return None
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else None


def log_event(
    db: Session,
    event: str,
    *,
    action: str,
    status: str = "SUCCESS",
    user_id: Optional[int] = None,
    vehicle_id: Optional[int] = None,
    gate_node: Optional[str] = None,
    details: Optional[str] = None,
    request: Optional[Request] = None,
    commit: bool = False,
) -> AuditEvent:
    entry = AuditEvent(
        event=event, action=action, status=status, user_id=user_id, vehicle_id=vehicle_id,
        gate_node=gate_node, details=details, ip_address=client_ip(request), timestamp=utc_now(),
    )
    db.add(entry)
    if commit:
        db.commit()
    return entry
