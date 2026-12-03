from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text, func
from app.core.db import Base

class DigitalParkingToken(Base):
    __tablename__ = "digital_parking_tokens"
    id = Column(Integer, primary_key=True, index=True)
    token_code = Column(String(100), unique=True, index=True, nullable=False)
    kind = Column(String(20), default="STANDARD", nullable=False)  # STANDARD | RECOVERY
    session_id = Column(Integer, ForeignKey("parking_sessions.id"), nullable=False, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    status = Column(String(50), default="ACTIVE")  # ACTIVE | USED | REVOKED | EXPIRED
    valid_until = Column(DateTime, nullable=False)
    qr_payload = Column(Text, nullable=True)
    used_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, onupdate=func.now())
