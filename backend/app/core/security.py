import hashlib
import hmac
import secrets
from datetime import timedelta

import bcrypt
from jose import jwt

from app.core.config import settings
from app.utils.time import utc_now


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8")[:72], bcrypt.gensalt()).decode()


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8")[:72], hashed.encode())
    except ValueError:
        return False


def create_access_token(subject: str, role: str, expires_delta: timedelta | None = None) -> str:
    expire = utc_now() + (expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES))
    payload = {"sub": subject, "role": role, "exp": expire}
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def generate_otp() -> str:
    return f"{secrets.randbelow(900000) + 100000:06d}"


def hash_secret(value: str) -> str:
    """Keyed hash for short secrets (OTPs) so they are never stored in plain text."""
    return hmac.new(settings.JWT_SECRET_KEY.encode(), value.encode(), hashlib.sha256).hexdigest()


def verify_secret(value: str, digest: str | None) -> bool:
    if not digest or value is None:
        return False
    return hmac.compare_digest(hash_secret(value), digest)


def sign_payload(payload: str) -> str:
    """Short HMAC signature appended to QR payloads so gates can detect forgery."""
    return hmac.new(settings.JWT_SECRET_KEY.encode(), payload.encode(), hashlib.sha256).hexdigest()[:16]
