from typing import Optional

from pydantic import BaseModel, Field

from app.schemas.common import ORMModel, UTCDateTime

PAYMENT_METHODS = "^(UPI|CARD|WALLET|FASTAG|CASH)$"


class PaymentCreate(BaseModel):
    session_id: int
    method: str = Field(pattern=PAYMENT_METHODS)


class PaymentResponse(ORMModel):
    id: int
    txn_code: str
    session_id: int
    session_code: Optional[str] = None
    user_id: int
    user_name: Optional[str] = None
    vehicle_id: int
    vehicle_number: Optional[str] = None
    amount: float
    method: str
    status: str
    receipt_no: Optional[str] = None
    paid_at: Optional[UTCDateTime] = None
    created_at: Optional[UTCDateTime] = None
