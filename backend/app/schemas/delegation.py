from typing import Optional

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import UTCDateTime
from app.schemas.user import normalize_phone


class DelegationCreate(BaseModel):
    session_id: int
    delegatee_name: str = Field(min_length=2, max_length=255)
    delegatee_phone: str
    relation: str = Field(default="Friend", max_length=100)
    valid_minutes: int = Field(default=240, ge=15, le=24 * 60)
    purpose: str = Field(default="Authorized vehicle pickup", max_length=500)

    _phone = field_validator("delegatee_phone")(normalize_phone)


class DelegationResponse(BaseModel):
    id: int
    delegation_code: str
    session_id: int
    session_code: Optional[str] = None
    vehicle_id: int
    vehicle_number: Optional[str] = None
    vehicle_model: Optional[str] = None
    slot_code: Optional[str] = None
    owner_id: int
    owner_name: Optional[str] = None
    owner_phone: Optional[str] = None
    delegatee_name: Optional[str] = None
    delegatee_phone: Optional[str] = None
    relation: Optional[str] = None
    valid_from: UTCDateTime
    valid_until: UTCDateTime
    purpose: Optional[str] = None
    status: str
    failed_attempts: int = 0
    qr_payload: Optional[str] = None
    created_at: Optional[UTCDateTime] = None
    revoked_at: Optional[UTCDateTime] = None
    completed_at: Optional[UTCDateTime] = None
    # The OTP is returned exactly once, in the response to creation. Only a hash is stored.
    otp: Optional[str] = None
