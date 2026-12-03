from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text, func
from app.core.db import Base

class RetrievalRequest(Base):
    __tablename__ = "retrieval_requests"
    id = Column(Integer, primary_key=True, index=True)
    request_code = Column(String(100), unique=True, index=True, nullable=False)
    session_id = Column(Integer, ForeignKey("parking_sessions.id"), nullable=False, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    method = Column(String(50))  # RFID | TOKEN | DELEGATION | RECOVERY | MANUAL
    auth_status = Column(String(50), default="PENDING")  # AUTHORIZED | REJECTED | PENDING
    payment_status = Column(String(50), default="Pending")
    amount_due = Column(Float, default=0.0)
    gate_status = Column(String(50), default="LOCKED")  # LOCKED | OPENED
    gate_node = Column(String(100))
    delegation_id = Column(Integer, ForeignKey("delegation_authorizations.id"), nullable=True)
    processed_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    processed_at = Column(DateTime, nullable=True)
    notes = Column(Text)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, onupdate=func.now())
