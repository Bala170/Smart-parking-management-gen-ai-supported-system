from typing import Optional

from pydantic import BaseModel

from app.schemas.common import UTCDateTime


class SessionCreate(BaseModel):
    vehicle_id: int
    slot_id: Optional[int] = None  # auto-assigned when omitted
    entry_gate: Optional[str] = None


class SessionResponse(BaseModel):
    id: int
    session_code: str
    vehicle_id: int
    vehicle_number: Optional[str] = None
    vehicle_model: Optional[str] = None
    vehicle_type: Optional[str] = None
    rfid_tag: Optional[str] = None
    rfid_status: Optional[str] = None
    slot_id: int
    slot_code: Optional[str] = None
    zone: Optional[str] = None
    user_id: int
    owner_name: Optional[str] = None
    owner_phone: Optional[str] = None
    entry_gate: Optional[str] = None
    exit_gate_assigned: Optional[str] = None
    entry_time: UTCDateTime
    exit_time: Optional[UTCDateTime] = None
    duration_minutes: int = 0
    hourly_rate: float
    current_fee: float
    amount_paid: float = 0
    amount_due: float = 0
    currency: str = "INR"
    status: str
    payment_status: str
    gate_status: Optional[str] = None
    retrieval_method: Optional[str] = None
    active_token_code: Optional[str] = None
    active_delegation_code: Optional[str] = None


class FeeResponse(BaseModel):
    duration_minutes: int
    hourly_rate: float
    current_fee: float
    amount_paid: float
    amount_due: float
