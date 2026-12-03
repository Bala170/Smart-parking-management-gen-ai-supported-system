"""Application settings loaded from environment variables (.env supported)."""
import json
import os
import secrets
from typing import List

from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[2]
# backend/.env is found regardless of the directory the server is started from.
load_dotenv(BACKEND_DIR / ".env")
load_dotenv()


def _bool(name: str, default: bool) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _list(name: str, default: List[str]) -> List[str]:
    raw = os.getenv(name)
    if not raw:
        return default
    try:
        parsed = json.loads(raw)
        return [str(v) for v in parsed] if isinstance(parsed, list) else default
    except ValueError:
        return [v.strip() for v in raw.split(",") if v.strip()]


class Settings:
    PROJECT_NAME: str = os.getenv("PROJECT_NAME", "Parkwise Smart Parking API")
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")
    API_V1_STR: str = os.getenv("API_V1_STR", "/api")
    BACKEND_CORS_ORIGINS: List[str] = _list(
        "BACKEND_CORS_ORIGINS", ["http://localhost:3000", "http://127.0.0.1:3000"]
    )
    DATABASE_URL: str = os.getenv("DATABASE_URL", f"sqlite:///{(BACKEND_DIR / 'parkwise.db').as_posix()}")

    JWT_SECRET_KEY: str = os.getenv("JWT_SECRET_KEY", "")
    JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "720"))

    # Shared secret that physical gate controllers (RFID readers / ESP32 / Raspberry Pi)
    # send in the X-Device-Key header when calling /api/gate/* endpoints.
    GATE_DEVICE_API_KEY: str = os.getenv("GATE_DEVICE_API_KEY", "")

    # OTP delivery: "console" logs the code on the server; "twilio" sends a real SMS.
    SMS_PROVIDER: str = os.getenv("SMS_PROVIDER", "console")
    TWILIO_ACCOUNT_SID: str = os.getenv("TWILIO_ACCOUNT_SID", "")
    TWILIO_AUTH_TOKEN: str = os.getenv("TWILIO_AUTH_TOKEN", "")
    TWILIO_FROM_NUMBER: str = os.getenv("TWILIO_FROM_NUMBER", "")
    # When true the OTP is also returned in API responses as `dev_otp` so the system
    # can be demonstrated without an SMS gateway. Forced off in production.
    EXPOSE_DEV_OTP: bool = _bool("EXPOSE_DEV_OTP", True)

    OTP_TTL_MINUTES: int = int(os.getenv("OTP_TTL_MINUTES", "10"))
    OTP_MAX_ATTEMPTS: int = int(os.getenv("OTP_MAX_ATTEMPTS", "5"))
    RECOVERY_TOKEN_TTL_MINUTES: int = int(os.getenv("RECOVERY_TOKEN_TTL_MINUTES", "60"))
    PAYMENT_GRACE_MINUTES: int = int(os.getenv("PAYMENT_GRACE_MINUTES", "15"))
    SLOT_STALE_SECONDS: int = int(os.getenv("SLOT_STALE_SECONDS", "90"))

    # Hourly tariff (INR) per slot type. Billing is per started hour, minimum one hour.
    # Override with JSON, e.g. TARIFFS={"Two-Wheeler": 25, "Four-Wheeler": 50}
    TARIFFS: dict = {
        "Two-Wheeler": 20.0,
        "Four-Wheeler": 40.0,
        "EV Charging": 60.0,
        "Delegated Pickup": 20.0,
        "Standard": 40.0,
        **{k: float(v) for k, v in json.loads(os.getenv("TARIFFS") or "{}").items()},
    }
    DEFAULT_TARIFF: float = float(os.getenv("DEFAULT_TARIFF", "30"))

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.lower() == "production"

    def validate(self) -> None:
        if self.is_production:
            if len(self.JWT_SECRET_KEY) < 32 or "CHANGE_ME" in self.JWT_SECRET_KEY:
                raise RuntimeError("JWT_SECRET_KEY must be set to a random 32+ character value in production")
            if not self.GATE_DEVICE_API_KEY or "CHANGE_ME" in self.GATE_DEVICE_API_KEY:
                raise RuntimeError("GATE_DEVICE_API_KEY must be set in production")
            self.EXPOSE_DEV_OTP = False
        if not self.JWT_SECRET_KEY:
            # Development fallback: random per-process secret (tokens reset on restart).
            self.JWT_SECRET_KEY = secrets.token_urlsafe(48)
        if not self.GATE_DEVICE_API_KEY:
            self.GATE_DEVICE_API_KEY = "dev-gate-key"


settings = Settings()
settings.validate()
