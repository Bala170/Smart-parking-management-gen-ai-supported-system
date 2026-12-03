from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text, func
from app.core.db import Base

class NonceRecord(Base):
    __tablename__ = "nonce_records"
    id = Column(Integer, primary_key=True, index=True)
    nonce = Column(String(255), unique=True, index=True, nullable=False)
    used_at = Column(DateTime, server_default=func.now())
    purpose = Column(String(100))
    reference_id = Column(String(100))
