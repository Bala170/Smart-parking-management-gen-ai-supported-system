from typing import Optional

from pydantic import BaseModel, Field

from app.schemas.common import UTCDateTime


class ExitRequest(BaseModel):
    """Credential presented at the exit gate."""
    method: str = Field(pattern="^(RFID|TOKEN|DELEGATION|RECOVERY)$")
    token_code: Optional[str] = None
    delegation_code: Optional[str] = None
    otp: Optional[str] = None
    rfid_tag: Optional[str] = None
    qr_payload: Optional[str] = None
    gate: str = "Gate 2 - Exit"


class EntryRequest(BaseModel):
    rfid_tag: Optional[str] = None
    vehicle_number: Optional[str] = None
    gate: str = "Gate 1 - Entry"


class RetrievalAction(BaseModel):
    action: str = Field(pattern="^(AUTHORIZE|REJECT)$")
    notes: Optional[str] = None


class RetrievalResponse(BaseModel):
    id: int
    request_code: str
    session_id: int
    session_code: Optional[str] = None
    vehicle_id: int
    vehicle_number: Optional[str] = None
    user_id: int
    user_name: Optional[str] = None
    slot_code: Optional[str] = None
    method: Optional[str] = None
    auth_status: str
    payment_status: str
    amount_due: float = 0
    gate_status: str
    gate_node: Optional[str] = None
    delegation_code: Optional[str] = None
    notes: Optional[str] = None
    processed_at: Optional[UTCDateTime] = None
    created_at: Optional[UTCDateTime] = None


class ExitResult(BaseModel):
    granted: bool
    gate_action: str  # OPEN | HOLD
    reason: str
    retrieval: Optional[RetrievalResponse] = None
