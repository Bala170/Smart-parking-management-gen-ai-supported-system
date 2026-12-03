import re
from typing import Optional

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import ORMModel, UTCDateTime

VEHICLE_TYPES = {"Two-Wheeler", "Four-Wheeler", "Four-Wheeler (EV)"}
PLATE_RE = re.compile(r"^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{1,4}$")


def normalize_plate(value: str) -> str:
    compact = re.sub(r"[\s\-]", "", value or "").upper()
    if not PLATE_RE.match(compact):
        raise ValueError("Invalid vehicle number (expected format like TN-09-BK-4821)")
    m = re.match(r"^([A-Z]{2})([0-9]{1,2})([A-Z]{0,3})([0-9]{1,4})$", compact)
    parts = [p for p in m.groups() if p]
    return "-".join(parts)


class VehicleCreate(BaseModel):
    vehicle_number: str
    model: str = Field(min_length=1, max_length=100)
    type: str = "Two-Wheeler"
    color: Optional[str] = Field(default=None, max_length=50)

    _plate = field_validator("vehicle_number")(normalize_plate)

    @field_validator("type")
    @classmethod
    def _type(cls, v: str) -> str:
        if v not in VEHICLE_TYPES:
            raise ValueError(f"type must be one of {sorted(VEHICLE_TYPES)}")
        return v


class VehicleUpdate(BaseModel):
    model: Optional[str] = Field(default=None, min_length=1, max_length=100)
    color: Optional[str] = Field(default=None, max_length=50)


class AdminVehicleUpdate(BaseModel):
    rfid_tag: Optional[str] = Field(default=None, max_length=100)
    rfid_status: Optional[str] = Field(default=None, pattern="^(Active|Pending Verification|Inactive)$")


class VehicleResponse(ORMModel):
    id: int
    vehicle_number: str
    model: Optional[str] = None
    type: Optional[str] = None
    color: Optional[str] = None
    rfid_tag: Optional[str] = None
    rfid_status: Optional[str] = None
    parking_status: Optional[str] = None
    owner_id: int
    slot_id: Optional[int] = None
    slot_code: Optional[str] = None
    active_session_id: Optional[int] = None
    active_session_code: Optional[str] = None
    owner_name: Optional[str] = None
    owner_phone: Optional[str] = None
    created_at: Optional[UTCDateTime] = None
