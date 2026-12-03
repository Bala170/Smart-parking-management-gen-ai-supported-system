"""Bootstrap the database.

    python -m app.seed            # migrate + parking layout + admin account
    python -m app.seed --demo     # also a demo driver with vehicles and past activity

Credentials come from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD (and SEED_DRIVER_*), with
development defaults below. Change them before deploying anywhere public.
"""
import argparse
import os
import random
import secrets
from datetime import timedelta
from pathlib import Path

from alembic import command
from alembic.config import Config

from app.core.db import SessionLocal
from app.core.security import hash_password
from app.models import (Camera, ParkingSession, ParkingSlot, ParkingZone, Payment, User, Vehicle)
from app.services.audit import log_event
from app.services.billing import compute_fee, tariff_for
from app.services.notify import notify
from app.services.parking import start_session
from app.utils.time import utc_now

ADMIN_EMAIL = os.getenv("SEED_ADMIN_EMAIL", "admin@parkwise.local")
ADMIN_PASSWORD = os.getenv("SEED_ADMIN_PASSWORD", "Admin@12345")
DRIVER_EMAIL = os.getenv("SEED_DRIVER_EMAIL", "driver@parkwise.local")
DRIVER_PASSWORD = os.getenv("SEED_DRIVER_PASSWORD", "Driver@12345")

LAYOUT = {
    "A": ("Zone A - Two-Wheeler Bay", [("Two-Wheeler", 12)]),
    "B": ("Zone B - Four-Wheeler", [("Four-Wheeler", 12)]),
    "C": ("Zone C - EV & Standard", [("EV Charging", 4), ("Delegated Pickup", 2), ("Standard", 6)]),
}


def migrate() -> None:
    cfg = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    cfg.set_main_option("script_location", str(Path(__file__).resolve().parents[1] / "alembic"))
    command.upgrade(cfg, "head")


def seed_layout(db) -> None:
    for code, (name, groups) in LAYOUT.items():
        zone = db.query(ParkingZone).filter_by(zone_code=code).first()
        if not zone:
            zone = ParkingZone(zone_code=code, name=name, description=f"{name} ({sum(n for _, n in groups)} bays)")
            db.add(zone)
            db.flush()
        n = 1
        for slot_type, count in groups:
            for _ in range(count):
                slot_code = f"{code}{n:02d}"
                if not db.query(ParkingSlot).filter_by(slot_code=slot_code).first():
                    db.add(ParkingSlot(slot_code=slot_code, zone=code, type=slot_type, status="AVAILABLE"))
                n += 1
        if not db.query(Camera).filter_by(camera_code=f"CAM-{code}-01").first():
            db.add(Camera(name=f"{name} overhead camera", camera_code=f"CAM-{code}-01", zone_id=zone.id,
                          status="OFFLINE", enabled=True))


def ensure_user(db, email, password, name, phone, role) -> User:
    user = db.query(User).filter_by(email=email).first()
    if not user:
        user = User(email=email, full_name=name, phone=phone, hashed_password=hash_password(password),
                    role=role, is_active=True)
        db.add(user)
        db.flush()
        print(f"  created {role}: {email} / {password}")
    return user


def seed_demo(db, driver: User) -> None:
    if db.query(Vehicle).filter_by(owner_id=driver.id).count():
        return
    bike = Vehicle(vehicle_number="TN-09-BK-4821", model="Honda CB350", type="Two-Wheeler", color="Black",
                   rfid_tag="RFID-9A2F-881C", rfid_status="Active", parking_status="Idle", owner_id=driver.id)
    car = Vehicle(vehicle_number="TN-02-CB-1904", model="Tata Nexon EV", type="Four-Wheeler (EV)", color="Grey",
                  rfid_tag="RFID-4B10-EE72", rfid_status="Active", parking_status="Idle", owner_id=driver.id)
    db.add_all([bike, car])
    db.flush()

    # A week of completed history so reports and charts have real data.
    rng = random.Random(42)
    now = utc_now()
    slots = {s.type: s for s in db.query(ParkingSlot).all()}
    for day in range(6, 0, -1):
        for vehicle, slot_type in ((bike, "Two-Wheeler"), (car, "EV Charging")):
            if rng.random() < 0.3:
                continue
            entry = (now - timedelta(days=day)).replace(hour=rng.randint(7, 11), minute=rng.randint(0, 59))
            exit_ = entry + timedelta(minutes=rng.randint(45, 420))
            rate = tariff_for(slot_type)
            fee = compute_fee(entry, exit_, rate)
            method = rng.choice(["RFID", "RFID", "TOKEN", "DELEGATION", "RECOVERY"])
            s = ParkingSession(session_code=f"TMP-{secrets.token_hex(4)}", vehicle_id=vehicle.id,
                               slot_id=slots[slot_type].id, user_id=driver.id, entry_gate="Gate 1 - Entry",
                               exit_gate_assigned="Gate 2 - Exit", entry_time=entry, exit_time=exit_,
                               duration_minutes=int((exit_ - entry).total_seconds() // 60), hourly_rate=rate,
                               current_fee=fee, status="COMPLETED", payment_status="Paid", gate_status="OPENED",
                               retrieval_method=method)
            db.add(s)
            db.flush()
            s.session_code = f"PS-{entry.year}-{s.id:05d}"
            db.add(Payment(txn_code=f"TXN-{entry.year}-{secrets.token_hex(4).upper()}", session_id=s.id,
                           user_id=driver.id, vehicle_id=vehicle.id, amount=fee,
                           method=rng.choice(["UPI", "CARD", "WALLET", "FASTAG"]), status="SUCCESS",
                           receipt_no=f"RCP-{secrets.token_hex(3).upper()}", paid_at=exit_ - timedelta(minutes=3)))
            log_event(db, "VEHICLE_EXIT", action=f"RETRIEVAL_{method}", user_id=driver.id, vehicle_id=vehicle.id,
                      gate_node="Gate 2 - Exit", details=f"{s.session_code} completed, ₹{fee:.2f}")

    # The bike is parked right now (started 2h ago) so live features can be shown.
    session = start_session(db, bike, db.query(ParkingSlot).filter_by(slot_code="A12").first(), "Gate 1 - Entry",
                            source="RFID")
    session.entry_time = now - timedelta(hours=2, minutes=10)
    notify(db, driver.id, "Welcome to Parkwise", "Your demo account is ready.", "System", "success")
    print("  demo vehicles, history and an active session created")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--demo", action="store_true", help="add a demo driver with data")
    args = parser.parse_args()
    print("Applying migrations...")
    migrate()
    db = SessionLocal()
    try:
        seed_layout(db)
        ensure_user(db, ADMIN_EMAIL, ADMIN_PASSWORD, "Parking Operator", "+919444011223", "admin")
        if args.demo:
            driver = ensure_user(db, DRIVER_EMAIL, DRIVER_PASSWORD, "Demo Driver", "+919840123456", "user")
            seed_demo(db, driver)
        db.commit()
        print("Seed complete.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
