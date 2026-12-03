from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text, func
from app.core.db import Base

class OtpChallenge(Base):
    """One-time password challenge (lost-token recovery). Only a keyed hash is stored."""
    __tablename__ = "otp_challenges"
    id = Column(Integer, primary_key=True, index=True)
    challenge_code = Column(String(50), unique=True, index=True, nullable=False)
    purpose = Column(String(50), nullable=False)  # RECOVERY
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=True)
    session_id = Column(Integer, ForeignKey("parking_sessions.id"), nullable=True)
    otp_hash = Column(String(128), nullable=False)
    attempts = Column(Integer, default=0, nullable=False)
    expires_at = Column(DateTime, nullable=False)
    consumed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
