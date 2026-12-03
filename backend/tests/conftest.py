import os
import tempfile

_tmp = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
os.environ["JWT_SECRET_KEY"] = "test-secret-key-that-is-long-enough-1234567890"
os.environ["GATE_DEVICE_API_KEY"] = "test-gate-key"
os.environ["EXPOSE_DEV_OTP"] = "true"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.db import Base, SessionLocal, engine  # noqa: E402
from app.core.rate_limit import reset_all  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.main import app  # noqa: E402
from app.models import ParkingSlot, User  # noqa: E402

GATE = {"X-Device-Key": "test-gate-key"}


@pytest.fixture(autouse=True)
def fresh_db():
    import app.models  # noqa: F401
    from sqlalchemy import text
    with engine.connect() as conn:
        conn.execute(text("PRAGMA foreign_keys=OFF"))
        Base.metadata.drop_all(bind=conn)
        conn.execute(text("PRAGMA foreign_keys=ON"))
        conn.commit()
    Base.metadata.create_all(bind=engine)
    reset_all()
    db = SessionLocal()
    for code, zone, stype in [("A01", "A", "Two-Wheeler"), ("A02", "A", "Two-Wheeler"),
                              ("B01", "B", "Four-Wheeler"), ("C01", "C", "EV Charging")]:
        db.add(ParkingSlot(slot_code=code, zone=zone, type=stype, status="AVAILABLE"))
    db.add(User(email="admin@test.com", full_name="Admin", phone="+919999999999",
                hashed_password=hash_password("Admin@12345"), role="admin", is_active=True))
    db.commit()
    db.close()
    yield


@pytest.fixture
def client():
    return TestClient(app)


def auth(client, email, password):
    r = client.post("/api/auth/login", data={"username": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["access_token"]}


@pytest.fixture
def admin(client):
    return auth(client, "admin@test.com", "Admin@12345")


@pytest.fixture
def driver(client):
    r = client.post("/api/auth/register", json={"email": "d@test.com", "full_name": "Driver One",
                                                "phone": "+91 98401 23456", "password": "Driver@123"})
    assert r.status_code == 201, r.text
    return {"Authorization": "Bearer " + r.json()["access_token"]}


@pytest.fixture
def parked(client, driver, admin):
    """Driver with an RFID-verified bike parked in slot A01. Returns (vehicle, session)."""
    v = client.post("/api/vehicles", json={"vehicle_number": "tn 09 bk 4821", "model": "CB350",
                                           "type": "Two-Wheeler"}, headers=driver).json()
    client.patch(f"/api/admin/vehicles/{v['id']}", json={"rfid_status": "Active"}, headers=admin)
    s = client.post("/api/parking-sessions", json={"vehicle_id": v["id"]}, headers=driver)
    assert s.status_code == 201, s.text
    return v, s.json()
