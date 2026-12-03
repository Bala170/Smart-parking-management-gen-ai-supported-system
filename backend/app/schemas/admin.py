from typing import Optional

from pydantic import BaseModel

from app.schemas.common import UTCDateTime


class AdminKPIs(BaseModel):
    total_vehicles_registered: int
    total_users: int
    active_parking_sessions: int
    total_slots: int
    available_slots: int
    occupied_slots: int
    reserved_slots: int
    maintenance_slots: int
    today_revenue: float
    active_delegations: int
    recovery_requests_today: int
    security_alerts_active: int
    pending_retrievals: int
    online_cameras: int
    total_cameras: int


class AuditResponse(BaseModel):
    id: int
    timestamp: Optional[UTCDateTime] = None
    event: str
    user_id: Optional[int] = None
    user_name: Optional[str] = None
    vehicle_id: Optional[int] = None
    vehicle_number: Optional[str] = None
    action: Optional[str] = None
    status: Optional[str] = None
    ip_address: Optional[str] = None
    gate_node: Optional[str] = None
    details: Optional[str] = None


class NotificationResponse(BaseModel):
    id: int
    title: str
    message: str
    category: str
    severity: str
    read: bool
    created_at: Optional[UTCDateTime] = None
