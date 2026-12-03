from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text, func
from app.core.db import Base

class ParkingSlot(Base):
    __tablename__ = "parking_slots"
    id = Column(Integer, primary_key=True, index=True)
    slot_code = Column(String(20), unique=True, nullable=False)
    zone = Column(String(10), index=True)
    type = Column(String(50))
    status = Column(String(50), default="AVAILABLE")  # AVAILABLE | OCCUPIED | RESERVED | MAINTENANCE
    vehicle_id = Column(Integer, ForeignKey("vehicles.id", use_alter=True), nullable=True)
    session_id = Column(Integer, ForeignKey("parking_sessions.id", use_alter=True), nullable=True)
    note = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, onupdate=func.now())
