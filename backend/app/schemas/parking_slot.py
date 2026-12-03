from typing import Optional

from pydantic import BaseModel, Field

from app.schemas.common import ORMModel, UTCDateTime

SLOT_STATUSES = "^(AVAILABLE|OCCUPIED|RESERVED|MAINTENANCE)$"


class SlotCreate(BaseModel):
    slot_code: str = Field(min_length=1, max_length=20)
    zone: str = Field(min_length=1, max_length=10)
    type: str = "Standard"
    status: str = Field(default="AVAILABLE", pattern="^(AVAILABLE|RESERVED|MAINTENANCE)$")
    note: Optional[str] = None


class SlotUpdate(BaseModel):
    status: Optional[str] = Field(default=None, pattern="^(AVAILABLE|RESERVED|MAINTENANCE)$")
    note: Optional[str] = None
    type: Optional[str] = None


class SlotResponse(ORMModel):
    id: int
    slot_code: str
    zone: Optional[str] = None
    type: Optional[str] = None
    status: Optional[str] = None
    note: Optional[str] = None
    hourly_rate: float = 0
    is_mine: bool = False
    # Populated for admins (and for the owner's own slot) only.
    vehicle_number: Optional[str] = None
    session_code: Optional[str] = None
    entry_time: Optional[UTCDateTime] = None
    updated_at: Optional[UTCDateTime] = None


class SlotSummary(BaseModel):
    total: int
    available: int
    occupied: int
    reserved: int
    maintenance: int
    occupancy_percentage: int
