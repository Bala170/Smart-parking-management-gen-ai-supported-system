from datetime import timedelta

from app.core.db import SessionLocal
from app.models import ParkingSession
from tests.conftest import GATE, auth


def _backdate(session_id, minutes):
    db = SessionLocal()
    s = db.get(ParkingSession, session_id)
    s.entry_time = s.entry_time - timedelta(minutes=minutes)
    db.commit()
    db.close()


# ---------- auth ----------
def test_register_cannot_self_assign_admin(client):
    r = client.post("/api/auth/register", json={"email": "x@test.com", "full_name": "Xavier", "phone": "9840123456",
                                                "password": "Password1", "role": "admin"})
    assert r.status_code == 201
    assert r.json()["user"]["role"] == "user"
    h = {"Authorization": "Bearer " + r.json()["access_token"]}
    assert client.get("/api/admin/stats", headers=h).status_code == 403


def test_login_wrong_password_and_disabled_user(client, driver, admin):
    assert client.post("/api/auth/login", data={"username": "d@test.com", "password": "nope"}).status_code == 401
    uid = client.get("/api/auth/me", headers=driver).json()["id"]
    client.patch(f"/api/admin/users/{uid}", json={"is_active": False}, headers=admin)
    assert client.post("/api/auth/login", data={"username": "d@test.com", "password": "Driver@123"}).status_code == 403
    assert client.get("/api/auth/me", headers=driver).status_code == 401


def test_protected_routes_require_auth(client):
    assert client.get("/api/vehicles").status_code == 401
    assert client.get("/api/admin/stats").status_code == 401


def test_weak_password_and_bad_phone_rejected(client):
    r = client.post("/api/auth/register", json={"email": "y@test.com", "full_name": "Yamini", "phone": "12",
                                                "password": "short"})
    assert r.status_code == 422


# ---------- vehicles & sessions ----------
def test_vehicle_plate_normalized_and_unique(client, driver):
    r = client.post("/api/vehicles", json={"vehicle_number": "tn09bk4821", "model": "CB", "type": "Two-Wheeler"},
                    headers=driver)
    assert r.status_code == 201 and r.json()["vehicle_number"] == "TN-09-BK-4821"
    assert r.json()["rfid_status"] == "Pending Verification"
    again = client.post("/api/vehicles", json={"vehicle_number": "TN-09-BK-4821", "model": "CB"}, headers=driver)
    assert again.status_code == 400


def test_session_auto_assigns_compatible_slot_and_server_tariff(client, parked):
    _, s = parked
    assert s["slot_code"] == "A01" and s["hourly_rate"] == 20.0 and s["status"] == "ACTIVE"


def test_cannot_park_same_vehicle_twice(client, driver, parked):
    v, _ = parked
    r = client.post("/api/parking-sessions", json={"vehicle_id": v["id"]}, headers=driver)
    assert r.status_code == 409


def test_cannot_use_other_users_vehicle(client, parked, admin):
    v, _ = parked
    other = client.post("/api/auth/register", json={"email": "o@test.com", "full_name": "Other", "phone": "9000000000",
                                                    "password": "Other@123"}).json()["access_token"]
    r = client.post("/api/parking-sessions", json={"vehicle_id": v["id"]}, headers={"Authorization": "Bearer " + other})
    assert r.status_code == 404


def test_fee_is_per_started_hour(client, driver, parked):
    _, s = parked
    _backdate(s["id"], 125)  # 2h05m -> 3 started hours
    fee = client.get(f"/api/parking-sessions/{s['id']}/fee", headers=driver).json()
    assert fee["current_fee"] == 60.0 and fee["amount_due"] == 60.0


# ---------- payments ----------
def test_payment_amount_is_server_computed(client, driver, parked):
    _, s = parked
    r = client.post("/api/payments", json={"session_id": s["id"], "method": "UPI", "amount": 0.01}, headers=driver)
    assert r.status_code == 201 and r.json()["amount"] == 20.0
    again = client.post("/api/payments", json={"session_id": s["id"], "method": "UPI"}, headers=driver)
    assert again.status_code == 400  # nothing due


# ---------- exit gate ----------
def test_exit_requires_payment_then_opens_and_frees_slot(client, driver, parked):
    v, s = parked
    token = client.get(f"/api/tokens/session/{s['id']}", headers=driver).json()
    held = client.post("/api/gate/exit", json={"method": "TOKEN", "qr_payload": token["qr_payload"]}, headers=GATE)
    assert held.json()["granted"] is False and "Payment" in held.json()["reason"]
    client.post("/api/payments", json={"session_id": s["id"], "method": "CARD"}, headers=driver)
    ok = client.post("/api/gate/exit", json={"method": "TOKEN", "qr_payload": token["qr_payload"]}, headers=GATE)
    assert ok.json()["granted"] is True and ok.json()["gate_action"] == "OPEN"
    sess = client.get(f"/api/parking-sessions/{s['id']}", headers=driver).json()
    assert sess["status"] == "COMPLETED" and sess["gate_status"] == "OPENED"
    slots = client.get("/api/parking-slots", headers=driver).json()
    assert next(x for x in slots if x["slot_code"] == "A01")["status"] == "AVAILABLE"
    replay = client.post("/api/gate/exit", json={"method": "TOKEN", "qr_payload": token["qr_payload"]}, headers=GATE)
    assert replay.json()["granted"] is False


def test_forged_qr_rejected(client, driver, parked):
    _, s = parked
    token = client.get(f"/api/tokens/session/{s['id']}", headers=driver).json()
    forged = token["qr_payload"][:-4] + "0000"
    r = client.post("/api/gate/exit", json={"method": "TOKEN", "qr_payload": forged}, headers=GATE)
    assert r.json()["granted"] is False and "signature" in r.json()["reason"]


def test_gate_requires_device_key_or_admin(client, driver):
    assert client.post("/api/gate/exit", json={"method": "RFID", "rfid_tag": "X"}).status_code == 401
    assert client.post("/api/gate/exit", json={"method": "RFID", "rfid_tag": "X"}, headers=driver).status_code == 401
    assert client.post("/api/gate/exit", json={"method": "RFID", "rfid_tag": "X"},
                       headers={"X-Device-Key": "wrong"}).status_code == 401


def test_rfid_entry_and_exit(client, driver, admin):
    v = client.post("/api/vehicles", json={"vehicle_number": "KA01MJ8800", "model": "City", "type": "Four-Wheeler"},
                    headers=driver).json()
    pending = client.post("/api/gate/entry", json={"rfid_tag": v["rfid_tag"]}, headers=GATE).json()
    assert pending["granted"] is False  # tag not verified yet
    client.patch(f"/api/admin/vehicles/{v['id']}", json={"rfid_status": "Active"}, headers=admin)
    entry = client.post("/api/gate/entry", json={"rfid_tag": v["rfid_tag"]}, headers=GATE).json()
    assert entry["granted"] is True and entry["session"]["slot_code"] == "B01"
    client.post("/api/payments", json={"session_id": entry["session"]["id"], "method": "FASTAG"}, headers=driver)
    out = client.post("/api/gate/exit", json={"method": "RFID", "rfid_tag": v["rfid_tag"]}, headers=GATE).json()
    assert out["granted"] is True


# ---------- recovery ----------
def test_recovery_requires_matching_phone_and_hides_otp_check(client, parked):
    bad = client.post("/api/recovery/request", json={"vehicle_number": "TN-09-BK-4821", "phone": "9000000001"})
    assert bad.status_code == 404
    r = client.post("/api/recovery/request", json={"vehicle_number": "TN09BK4821", "phone": "+919840123456"})
    assert r.status_code == 200 and r.json()["masked_phone"].startswith("+91")
    assert "new_token_code" not in r.json()


def test_recovery_otp_attempt_limit_and_credential(client, driver, parked):
    _, s = parked
    r = client.post("/api/recovery/request", json={"vehicle_number": "TN-09-BK-4821", "phone": "9840123456"}).json()
    for _ in range(5):
        assert client.post("/api/recovery/verify", json={"recovery_id": r["recovery_id"], "otp": "000000"}).status_code == 400
    locked = client.post("/api/recovery/verify", json={"recovery_id": r["recovery_id"], "otp": r["dev_otp"]})
    assert locked.status_code == 429
    r2 = client.post("/api/recovery/request", json={"vehicle_number": "TN-09-BK-4821", "phone": "9840123456"}).json()
    cred = client.post("/api/recovery/verify", json={"recovery_id": r2["recovery_id"], "otp": r2["dev_otp"]})
    assert cred.status_code == 200
    reuse = client.post("/api/recovery/verify", json={"recovery_id": r2["recovery_id"], "otp": r2["dev_otp"]})
    assert reuse.status_code == 400
    client.post("/api/payments", json={"session_id": s["id"], "method": "UPI"}, headers=driver)
    out = client.post("/api/gate/exit", json={"method": "RECOVERY", "token_code": cred.json()["token_code"]},
                      headers=GATE).json()
    assert out["granted"] is True


def test_recovery_revokes_old_token(client, driver, parked):
    _, s = parked
    old = client.get(f"/api/tokens/session/{s['id']}", headers=driver).json()
    r = client.post("/api/recovery/request", json={"vehicle_number": "TN-09-BK-4821", "phone": "9840123456"}).json()
    client.post("/api/recovery/verify", json={"recovery_id": r["recovery_id"], "otp": r["dev_otp"]})
    client.post("/api/payments", json={"session_id": s["id"], "method": "UPI"}, headers=driver)
    out = client.post("/api/gate/exit", json={"method": "TOKEN", "token_code": old["token_code"]}, headers=GATE).json()
    assert out["granted"] is False


# ---------- delegation ----------
def test_delegate_can_exit_without_owner_login(client, driver, parked):
    _, s = parked
    d = client.post("/api/delegation", json={"session_id": s["id"], "delegatee_name": "Arun",
                                             "delegatee_phone": "9444187654", "valid_minutes": 60}, headers=driver).json()
    assert len(d["otp"]) == 6
    listed = client.get("/api/delegation/my", headers=driver).json()
    assert listed[0]["otp"] is None  # OTP shown once only
    client.post("/api/payments", json={"session_id": s["id"], "method": "UPI"}, headers=driver)
    wrong = client.post("/api/gate/exit", json={"method": "DELEGATION", "delegation_code": d["delegation_code"],
                                                "otp": "111111"}, headers=GATE).json()
    assert wrong["granted"] is False
    ok = client.post("/api/gate/exit", json={"method": "DELEGATION", "qr_payload": d["qr_payload"], "otp": d["otp"]},
                     headers=GATE).json()
    assert ok["granted"] is True
    assert client.get("/api/delegation/my", headers=driver).json()[0]["status"] == "COMPLETED"


def test_delegation_locks_after_failed_otps(client, driver, parked):
    _, s = parked
    d = client.post("/api/delegation", json={"session_id": s["id"], "delegatee_name": "Arun",
                                             "delegatee_phone": "9444187654"}, headers=driver).json()
    for _ in range(5):
        client.post("/api/gate/exit", json={"method": "DELEGATION", "delegation_code": d["delegation_code"],
                                            "otp": "111111"}, headers=GATE)
    assert client.get("/api/delegation/my", headers=driver).json()[0]["status"] == "LOCKED"


def test_revoked_delegation_rejected(client, driver, parked):
    _, s = parked
    d = client.post("/api/delegation", json={"session_id": s["id"], "delegatee_name": "Arun",
                                             "delegatee_phone": "9444187654"}, headers=driver).json()
    assert client.post(f"/api/delegation/{d['id']}/revoke", headers=driver).status_code == 200
    r = client.post("/api/gate/exit", json={"method": "DELEGATION", "delegation_code": d["delegation_code"],
                                            "otp": d["otp"]}, headers=GATE).json()
    assert r["granted"] is False


# ---------- admin ----------
def test_admin_stats_revenue_is_sum(client, driver, admin, parked):
    _, s = parked
    _backdate(s["id"], 90)
    client.post("/api/payments", json={"session_id": s["id"], "method": "UPI"}, headers=driver)
    stats = client.get("/api/admin/stats", headers=admin).json()
    assert stats["today_revenue"] == 40.0 and stats["active_parking_sessions"] == 1


def test_admin_cash_payment_and_held_retrieval_release(client, driver, admin, parked):
    v, s = parked
    held = client.post("/api/gate/exit", json={"method": "RFID", "rfid_tag": v["rfid_tag"]}, headers=admin).json()
    rid = held["retrieval"]["id"]
    assert client.post(f"/api/admin/retrievals/{rid}/action", json={"action": "AUTHORIZE"}, headers=admin).status_code == 402
    client.post(f"/api/admin/payments/sessions/{s['id']}/cash", headers=admin)
    r = client.post(f"/api/admin/retrievals/{rid}/action", json={"action": "AUTHORIZE"}, headers=admin)
    assert r.status_code == 200 and r.json()["gate_status"] == "OPENED"


def test_admin_slot_override_blocked_when_occupied(client, admin, parked):
    slots = client.get("/api/parking-slots", headers=admin).json()
    a01 = next(x for x in slots if x["slot_code"] == "A01")
    assert a01["vehicle_number"] == "TN-09-BK-4821"
    assert client.patch(f"/api/parking-slots/{a01['id']}", json={"status": "MAINTENANCE"}, headers=admin).status_code == 409
    a02 = next(x for x in slots if x["slot_code"] == "A02")
    r = client.patch(f"/api/parking-slots/{a02['id']}", json={"status": "MAINTENANCE", "note": "sensor"}, headers=admin)
    assert r.status_code == 200 and r.json()["status"] == "MAINTENANCE"


def test_slot_privacy_for_other_drivers(client, parked):
    other = client.post("/api/auth/register", json={"email": "p@test.com", "full_name": "Priya", "phone": "9000000002",
                                                    "password": "Other@123"}).json()["access_token"]
    slots = client.get("/api/parking-slots", headers={"Authorization": "Bearer " + other}).json()
    a01 = next(x for x in slots if x["slot_code"] == "A01")
    assert a01["status"] == "OCCUPIED" and a01["vehicle_number"] is None


def test_audit_and_notifications_recorded(client, driver, admin, parked):
    logs = client.get("/api/admin/audit?search=VEHICLE_ENTRY", headers=admin).json()
    assert any(l["event"] == "VEHICLE_ENTRY" for l in logs)
    notes = client.get("/api/notifications", headers=driver).json()
    assert any(n["category"] == "Entry" for n in notes)
    client.post("/api/notifications/read-all", headers=driver)
    assert all(n["read"] for n in client.get("/api/notifications", headers=driver).json())


def test_timestamps_are_utc_marked(client, driver, parked):
    _, s = parked
    assert s["entry_time"].endswith("Z")


def test_analytics_endpoints(client, admin, parked):
    assert len(client.get("/api/admin/occupancy-trend?hours=6", headers=admin).json()) == 6
    assert len(client.get("/api/admin/revenue-trend?days=7", headers=admin).json()) == 7
    assert client.get("/api/admin/retrieval-stats", headers=admin).status_code == 200


def test_monitoring_websocket_requires_admin_token(client, admin):
    import pytest
    from starlette.websockets import WebSocketDisconnect
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/api/monitoring/ws") as ws:
            ws.receive_text()
    token = admin["Authorization"].split()[1]
    with client.websocket_connect(f"/api/monitoring/ws?token={token}") as ws:
        assert "total_slots" in ws.receive_text()


def test_stale_slots_only_in_zones_with_a_reporting_camera(client, admin):
    from app.models import ParkingSlot

    zone = client.post("/api/monitoring/zones", headers=admin, json={"name": "Zone A", "zone_code": "A"}).json()
    cam = client.post("/api/monitoring/cameras", headers=admin,
                      json={"name": "Cam A", "camera_code": "CAM-A", "zone_id": zone["id"]}).json()

    def age_all_slots():
        db = SessionLocal()
        for slot in db.query(ParkingSlot).all():
            slot.updated_at = slot.updated_at - timedelta(hours=1) if slot.updated_at else None
        db.commit()
        db.close()

    # A configured camera that has never reported does not make bays stale.
    age_all_slots()
    assert client.get("/api/monitoring/summary", headers=admin).json()["stale_slots"] == 0

    # After zone A's camera reports, only zone A bays can go stale.
    r = client.post("/api/monitoring/ingest", headers=GATE, json={"camera_id": cam["id"], "occupied_slot_codes": ["A01"]})
    assert r.status_code == 200
    assert client.get("/api/monitoring/summary", headers=admin).json()["stale_slots"] == 0
    age_all_slots()
    assert client.get("/api/monitoring/summary", headers=admin).json()["stale_slots"] == 2
    slots = {s["slot_code"]: s for s in client.get("/api/monitoring/slots", headers=admin).json()}
    assert slots["A01"]["stale"] and not slots["B01"]["stale"]
