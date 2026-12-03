from typing import Optional

from pydantic import BaseModel

from app.schemas.common import ORMModel, UTCDateTime


class TokenGenerate(BaseModel):
    session_id: int


class TokenResponse(ORMModel):
    id: int
    token_code: str
    kind: str
    session_id: int
    session_code: Optional[str] = None
    vehicle_id: int
    vehicle_number: Optional[str] = None
    vehicle_model: Optional[str] = None
    slot_code: Optional[str] = None
    entry_time: Optional[UTCDateTime] = None
    status: str
    valid_until: UTCDateTime
    qr_payload: Optional[str] = None
    used_at: Optional[UTCDateTime] = None
    created_at: Optional[UTCDateTime] = None
