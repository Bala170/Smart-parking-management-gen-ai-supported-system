from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.camera import Camera
from app.models.detection import VehicleDetection
from app.models.parking_slot import ParkingSlot
from app.models.parking_zone import ParkingZone
from app.utils.time import utc_now

STALE_AFTER = timedelta(seconds=settings.SLOT_STALE_SECONDS)


def camera_zone_code(db: Session, camera: Camera) -> str | None:
    if not camera.zone_id:
        return None
    zone = db.get(ParkingZone, camera.zone_id)
    return zone.zone_code if zone else None


def ingest_demo_frame(db: Session, camera: Camera, occupied_slot_codes: list[str],
                      vehicle_plates: dict[str, str], source: str = "demo") -> list[VehicleDetection]:
    """Apply one camera frame: listed slots become OCCUPIED; other slots the camera covers
    become AVAILABLE unless a parking session still holds them."""
    now = utc_now()
    occupied = {code.strip().upper() for code in occupied_slot_codes}
    zone_code = camera_zone_code(db, camera)
    query = db.query(ParkingSlot)
    if zone_code:
        query = query.filter(ParkingSlot.zone == zone_code)
    detections = []
    for slot in query.all():
        if slot.status == "MAINTENANCE":
            continue
        if slot.slot_code.upper() in occupied:
            detection = VehicleDetection(
                camera_id=camera.id, slot_id=slot.id, vehicle_plate=vehicle_plates.get(slot.slot_code),
                vehicle_type=slot.type, confidence=0.97, detected_at=now, source=source)
            slot.status = "OCCUPIED"
            db.add(detection)
            detections.append(detection)
        elif slot.status == "OCCUPIED" and slot.session_id is None:
            slot.status = "AVAILABLE"
        slot.updated_at = now

    camera.status = "ONLINE"
    camera.last_seen_at = now
    db.commit()
    for detection in detections:
        db.refresh(detection)
    return detections


ALL_ZONES = "*"


def monitored_zones(db: Session, cameras: list[Camera] | None = None) -> set[str]:
    """Zones whose bay state is fed by a camera that has reported at least once.
    A camera without a zone covers every bay (ALL_ZONES). Bays outside these zones are
    managed by gate events only and are never considered stale."""
    cameras = cameras if cameras is not None else db.query(Camera).all()
    zones: set[str] = set()
    for camera in cameras:
        if not camera.enabled or camera.last_seen_at is None:
            continue
        zones.add(camera_zone_code(db, camera) or ALL_ZONES)
    return zones


def is_slot_stale(slot: ParkingSlot, now: datetime | None = None, zones: set[str] | None = None) -> bool:
    """True when a camera-monitored bay has had no fresh update within SLOT_STALE_SECONDS."""
    if zones is not None and ALL_ZONES not in zones and slot.zone not in zones:
        return False
    if zones is not None and not zones:
        return False
    now = now or utc_now()
    updated_at = slot.updated_at or slot.created_at
    return bool(updated_at and now - updated_at > STALE_AFTER)


def monitoring_summary(db: Session) -> dict:
    now = utc_now()
    slots = db.query(ParkingSlot).all()
    cameras = db.query(Camera).all()
    last_detection = db.query(VehicleDetection).order_by(VehicleDetection.detected_at.desc()).first()
    zones = monitored_zones(db, cameras)
    return {
        "total_slots": len(slots),
        "occupied_slots": sum(1 for slot in slots if slot.status == "OCCUPIED"),
        "available_slots": sum(1 for slot in slots if slot.status == "AVAILABLE"),
        # Staleness only applies to bays whose state is fed by a reporting camera/sensor.
        "stale_slots": sum(1 for slot in slots if is_slot_stale(slot, now, zones)),
        "online_cameras": sum(
            1 for camera in cameras
            if camera.status == "ONLINE" and camera.last_seen_at and now - camera.last_seen_at <= STALE_AFTER),
        "total_cameras": len(cameras),
        "last_event_at": last_detection.detected_at if last_detection else None,
    }
