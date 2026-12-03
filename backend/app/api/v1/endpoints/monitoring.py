import asyncio
import json

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from app.core.db import SessionLocal, get_db
from app.deps import require_admin, require_gate_actor, user_from_token
from app.models.camera import Camera
from app.models.detection import VehicleDetection
from app.models.parking_zone import ParkingZone
from app.models.parking_slot import ParkingSlot
from app.schemas.monitoring import (
    CameraCreate,
    CameraResponse,
    DemoIngestRequest,
    DetectionResponse,
    MonitoringSummary,
    ZoneCreate,
    ZoneResponse,
)
from app.services.monitoring import ingest_demo_frame, is_slot_stale, monitored_zones, monitoring_summary
from app.utils.time import utc_now

router = APIRouter()


@router.get("/summary", response_model=MonitoringSummary)
def get_summary(db: Session = Depends(get_db), _=Depends(require_admin)):
    return monitoring_summary(db)


@router.get("/zones", response_model=list[ZoneResponse])
def list_zones(db: Session = Depends(get_db), _=Depends(require_admin)):
    return db.query(ParkingZone).order_by(ParkingZone.zone_code).all()


@router.post("/zones", response_model=ZoneResponse)
def create_zone(data: ZoneCreate, db: Session = Depends(get_db), _=Depends(require_admin)):
    if db.query(ParkingZone).filter(ParkingZone.zone_code == data.zone_code).first():
        raise HTTPException(409, "Zone code already exists")
    zone = ParkingZone(**data.model_dump())
    db.add(zone)
    db.commit()
    db.refresh(zone)
    return zone


@router.get("/cameras", response_model=list[CameraResponse])
def list_cameras(db: Session = Depends(get_db), _=Depends(require_admin)):
    return db.query(Camera).order_by(Camera.camera_code).all()


@router.post("/cameras", response_model=CameraResponse)
def create_camera(data: CameraCreate, db: Session = Depends(get_db), _=Depends(require_admin)):
    if db.query(Camera).filter(Camera.camera_code == data.camera_code).first():
        raise HTTPException(409, "Camera code already exists")
    camera = Camera(**data.model_dump())
    db.add(camera)
    db.commit()
    db.refresh(camera)
    return camera


@router.get("/detections", response_model=list[DetectionResponse])
def list_detections(limit: int = 50, db: Session = Depends(get_db), _=Depends(require_admin)):
    limit = min(max(limit, 1), 200)
    return db.query(VehicleDetection).order_by(VehicleDetection.detected_at.desc()).limit(limit).all()


@router.get("/slots")
def list_monitoring_slots(db: Session = Depends(get_db), _=Depends(require_admin)):
    now = utc_now()
    zones = monitored_zones(db)
    result = []
    for slot in db.query(ParkingSlot).all():
        stale = is_slot_stale(slot, now, zones)
        result.append({
            "id": slot.id,
            "slot_code": slot.slot_code,
            "zone": slot.zone,
            "type": slot.type,
            "status": slot.status if not stale else "UNKNOWN",
            "stale": stale,
            "updated_at": slot.updated_at,
        })
    return result


@router.post("/ingest", response_model=list[DetectionResponse])
@router.post("/demo/ingest", response_model=list[DetectionResponse])
def ingest_demo(data: DemoIngestRequest, db: Session = Depends(get_db), _=Depends(require_gate_actor)):
    """Camera / occupancy-sensor frame. Cameras authenticate with X-Device-Key."""
    camera = db.query(Camera).filter(Camera.id == data.camera_id, Camera.enabled.is_(True)).first()
    if not camera:
        raise HTTPException(404, "Enabled camera not found")
    return ingest_demo_frame(db, camera, data.occupied_slot_codes, data.vehicle_plates, data.source)


@router.websocket("/ws")
async def monitoring_socket(websocket: WebSocket, token: str = Query(default="")):
    """Pushes the monitoring summary every 5 s. Browsers cannot set headers on WebSockets,
    so the admin JWT is passed as ?token=..."""
    db = SessionLocal()
    try:
        user = user_from_token(token, db)
    finally:
        db.close()
    if user is None or user.role != "admin":
        await websocket.close(code=4401)
        return
    await websocket.accept()
    try:
        while True:
            db = SessionLocal()
            try:
                summary = monitoring_summary(db)
            finally:
                db.close()
            await websocket.send_text(json.dumps(summary, default=lambda v: v.isoformat() + "Z"))
            await asyncio.sleep(5)
    except (WebSocketDisconnect, RuntimeError):
        return
