import re
from typing import Optional

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.schemas.common import ORMModel, UTCDateTime

PHONE_RE = re.compile(r"^\+?[0-9][0-9 \-]{8,16}$")


def normalize_phone(value: Optional[str]) -> Optional[str]:
    if value is None or value == "":
        return None
    value = value.strip()
    if not PHONE_RE.match(value):
        raise ValueError("Enter a valid mobile number (10+ digits)")
    return re.sub(r"[ \-]", "", value)


class UserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=255)
    phone: str
    password: str = Field(min_length=8, max_length=128)

    _phone = field_validator("phone")(normalize_phone)


class UserUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    phone: Optional[str] = None

    _phone = field_validator("phone")(normalize_phone)


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class AdminUserUpdate(BaseModel):
    is_active: Optional[bool] = None
    role: Optional[str] = Field(default=None, pattern="^(user|admin)$")


class UserResponse(ORMModel):
    id: int
    email: str
    full_name: str
    phone: Optional[str] = None
    role: str
    is_active: bool
    created_at: Optional[UTCDateTime] = None


class AdminUserResponse(UserResponse):
    vehicle_count: int = 0
    session_count: int = 0


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
