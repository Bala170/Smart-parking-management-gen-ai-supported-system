from typing import Optional

from pydantic import BaseModel, Field

from app.schemas.common import UTCDateTime


class RecoveryRequest(BaseModel):
    vehicle_number: str
    phone: str


class RecoveryRequestResponse(BaseModel):
    recovery_id: str
    masked_phone: str
    session_code: str
    slot_code: Optional[str] = None
    vehicle_number: str
    expires_at: UTCDateTime
    message: str
    dev_otp: Optional[str] = None  # only when EXPOSE_DEV_OTP is enabled (never in production)


class RecoveryVerify(BaseModel):
    recovery_id: str
    otp: str = Field(min_length=6, max_length=6)


class RecoveryCredential(BaseModel):
    token_code: str
    qr_payload: str
    valid_until: UTCDateTime
    valid_minutes: int
    session_code: str
    vehicle_number: str
    vehicle_model: Optional[str] = None
    slot_code: Optional[str] = None
