from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text, func
from app.core.db import Base

class DelegationAuthorization(Base):
    __tablename__ = "delegation_authorizations"
    id = Column(Integer, primary_key=True, index=True)
    delegation_code = Column(String(100), unique=True, index=True, nullable=False)
    session_id = Column(Integer, ForeignKey("parking_sessions.id"), nullable=False)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=False)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    delegatee_name = Column(String(255))
    delegatee_phone = Column(String(20))
    relation = Column(String(100))
    valid_from = Column(DateTime, nullable=False)
    valid_until = Column(DateTime, nullable=False)
    purpose = Column(Text)
    status = Column(String(50), default="ACTIVE")  # ACTIVE | COMPLETED | REVOKED | EXPIRED | LOCKED
    otp_hash = Column(String(128))
    failed_attempts = Column(Integer, default=0, nullable=False)
    qr_payload = Column(Text)
    revoked_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, onupdate=func.now())
