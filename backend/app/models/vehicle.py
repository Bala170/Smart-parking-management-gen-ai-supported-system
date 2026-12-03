from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text, func
from app.core.db import Base

class Vehicle(Base):
    __tablename__ = "vehicles"
    id = Column(Integer, primary_key=True, index=True)
    vehicle_number = Column(String(50), unique=True, index=True, nullable=False)
    model = Column(String(100))
    type = Column(String(50))
    color = Column(String(50))
    rfid_tag = Column(String(100), unique=True, nullable=True, index=True)
    rfid_status = Column(String(50), default="Pending Verification")  # Active | Pending Verification | Inactive
    parking_status = Column(String(50), default="Idle")  # Idle | Parked
    active_session_id = Column(Integer, ForeignKey("parking_sessions.id", use_alter=True), nullable=True)
    slot_id = Column(Integer, ForeignKey("parking_slots.id", use_alter=True), nullable=True)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, onupdate=func.now())
