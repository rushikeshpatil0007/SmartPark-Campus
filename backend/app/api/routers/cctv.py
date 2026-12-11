from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import desc, or_, func
from typing import List, Optional, Dict, Any
from datetime import datetime, timedelta

from backend.app.database import get_db
from backend.app.models.models import (
    Camera, CameraHealthEvent, AIDetectionEvent,
    DeviceIssueTicket, User, AuditLog
)
from backend.app.schemas.schemas import (
    CameraOut, CameraCreate, CameraUpdate, CameraHealthEventOut,
    CameraStreamOut, FootageExportRequest, FootageExportResponse,
    CCTVAlertOut
)
from backend.app.services.cctv.camera_provider import get_camera_provider
from backend.app.api.deps import get_current_user, require_roles, log_audit

router = APIRouter(prefix="/cctv", tags=["CCTV Camera Monitoring"])

@router.get("/cameras", response_model=List[CameraOut])
def get_cameras(
    status: Optional[str] = None,
    zone_id: Optional[int] = None,
    gate: Optional[str] = None,
    location: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """
    Retrieves all CCTV cameras with search and multi-criteria filtering:
    - Status (ONLINE, OFFLINE, DEGRADED, MAINTENANCE)
    - Gate
    - Location
    - Text search on camera code and name
    Includes storage telemetry, AI pipeline status, and incident references.
    """
    query = db.query(Camera)
    if status and status != "ALL":
        query = query.filter(Camera.status == status.upper())
    if zone_id:
        query = query.filter(Camera.zone_id == zone_id)
    if gate and gate != "ALL":
        query = query.filter(Camera.gate_name.ilike(f"%{gate}%"))
    if location and location != "ALL":
        query = query.filter(Camera.location.ilike(f"%{location}%"))
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(or_(Camera.camera_code.ilike(term), Camera.name.ilike(term), Camera.location.ilike(term)))

    cameras = query.all()
    results = []

    for c in cameras:
        storage_pct = round((c.storage_used_gb / max(1.0, c.storage_total_gb)) * 100.0, 1)

        # Count recent detection events
        det_count = db.query(AIDetectionEvent).filter(AIDetectionEvent.camera_id == c.id).count()

        # Count active issues / incident tickets
        issue_count = db.query(DeviceIssueTicket).filter(
            DeviceIssueTicket.camera_id == c.id,
            DeviceIssueTicket.status.in_(["REPORTED", "ACKNOWLEDGED", "IN_PROGRESS"])
        ).count()

        results.append({
            "id": c.id,
            "camera_code": c.camera_code,
            "name": c.name,
            "location": c.location,
            "gate_name": c.gate_name or "North Gate A",
            "zone_id": c.zone_id,
            "stream_url": c.stream_url,
            "ip_address": c.ip_address,
            "status": c.status,
            "stream_status": c.stream_status or ("CONNECTED" if c.status == "ONLINE" else "UNAVAILABLE"),
            "ai_processing_status": c.ai_processing_status or ("ACTIVE" if c.status == "ONLINE" else "PAUSED"),
            "fps": c.fps,
            "resolution": c.resolution,
            "last_heartbeat": c.last_heartbeat,
            "storage_used_gb": c.storage_used_gb or 650.0,
            "storage_total_gb": c.storage_total_gb or 1000.0,
            "retention_days": c.retention_days or 30,
            "storage_percent": storage_pct,
            "recent_incident_count": issue_count,
            "recent_detection_count": det_count,
            "is_simulated": c.is_simulated,
            "zone_name": c.zone.name if c.zone else "Campus Perimeter"
        })
    return results

@router.get("/cameras/{camera_id}/stream", response_model=CameraStreamOut)
def get_camera_stream_manifest(
    camera_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["admin", "security"]))
):
    """
    Role-based camera stream access.
    SECURITY & PRIVACY ENFORCEMENT:
    - Restricted strictly to authorized staff (admin, security).
    - Faculty and students are strictly blocked (403 Forbidden).
    - Camera credentials and internal auth secrets are NEVER exposed in the manifest.
    - Every viewing access is logged into AuditLog.
    """
    camera = db.query(Camera).filter(Camera.id == camera_id).first()
    if not camera:
        raise HTTPException(status_code=404, detail="Camera not found")

    provider = get_camera_provider(is_simulated=camera.is_simulated)
    manifest = provider.get_stream_manifest(camera, current_user, db)
    return manifest

@router.post("/cameras/{camera_id}/export-footage", response_model=FootageExportResponse)
def export_camera_footage(
    camera_id: int,
    payload: FootageExportRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["admin", "security"]))
):
    """
    Authorized CCTV footage export.
    SECURITY & AUDIT ENFORCEMENT:
    - Restricted to admin/security roles.
    - Mandatory documented purpose/reason required for chain of custody.
    - Generates digital signature hash and permanent audit log entry.
    """
    if not payload.reason or not payload.reason.strip():
        raise HTTPException(status_code=400, detail="Documented purpose / legal reason is mandatory for footage export")

    if payload.end_time <= payload.start_time:
        raise HTTPException(status_code=400, detail="End time must be after start time")

    camera = db.query(Camera).filter(Camera.id == camera_id).first()
    if not camera:
        raise HTTPException(status_code=404, detail="Camera not found")

    provider = get_camera_provider(is_simulated=camera.is_simulated)
    export_result = provider.export_footage(
        camera=camera,
        user=current_user,
        start_time=payload.start_time,
        end_time=payload.end_time,
        reason=payload.reason.strip(),
        format_str=payload.format,
        db=db
    )
    return export_result

@router.get("/alerts", response_model=List[CCTVAlertOut])
def get_cctv_alerts(db: Session = Depends(get_db)):
    """
    Returns real-time system alerts across all cameras for:
    1. Camera failure (OFFLINE)
    2. Unavailable stream (UNAVAILABLE, FAILED)
    3. AI processing failure (PROCESSING_FAILURE)
    4. Storage nearing capacity (>= 85.0%)
    """
    cameras = db.query(Camera).all()
    all_alerts = []

    for cam in cameras:
        provider = get_camera_provider(is_simulated=cam.is_simulated)
        cam_alerts = provider.evaluate_health_and_alerts(cam, db)
        all_alerts.extend(cam_alerts)

    return all_alerts

@router.get("/cameras/{camera_id}/recent-activity", response_model=dict)
def get_camera_recent_activity(
    camera_id: int,
    limit: int = 10,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["admin", "security"]))
):
    """
    Retrieves recent ANPR vehicle detections, health diagnostics, and incident ticket references
    for a specific CCTV camera.
    """
    camera = db.query(Camera).filter(Camera.id == camera_id).first()
    if not camera:
        raise HTTPException(status_code=404, detail="Camera not found")

    # Recent ANPR detections
    detections = db.query(AIDetectionEvent).filter(
        AIDetectionEvent.camera_id == camera_id
    ).order_by(desc(AIDetectionEvent.timestamp)).limit(limit).all()

    det_list = []
    for d in detections:
        det_list.append({
            "id": d.id,
            "plate_number": d.detected_plate,
            "vehicle_type": d.vehicle_type,
            "confidence": round((d.confidence_score or 0.9) * 100.0, 1),
            "timestamp": d.timestamp.isoformat(),
            "cropped_plate_url": d.cropped_plate_url,
            "review_status": d.review_status,
            "gate_type": d.gate_type or "ENTRY"
        })

    # Recent health events
    health_events = db.query(CameraHealthEvent).filter(
        CameraHealthEvent.camera_id == camera_id
    ).order_by(desc(CameraHealthEvent.timestamp)).limit(10).all()

    health_list = []
    for h in health_events:
        health_list.append({
            "id": h.id,
            "event_type": h.event_type,
            "severity": h.severity,
            "description": h.description,
            "timestamp": h.timestamp.isoformat(),
            "resolved": h.resolved
        })

    # Related device issue tickets
    issue_tickets = db.query(DeviceIssueTicket).filter(
        DeviceIssueTicket.camera_id == camera_id
    ).order_by(desc(DeviceIssueTicket.created_at)).limit(5).all()

    issue_list = []
    for t in issue_tickets:
        issue_list.append({
            "id": t.id,
            "ticket_number": t.ticket_number,
            "issue_type": t.issue_type,
            "severity": t.severity,
            "title": t.title,
            "status": t.status,
            "reporter_name": t.reporter_name,
            "created_at": t.created_at.isoformat()
        })

    return {
        "camera_id": camera.id,
        "camera_code": camera.camera_code,
        "name": camera.name,
        "location": camera.location,
        "gate_name": camera.gate_name or "North Gate A",
        "recent_detections": det_list,
        "health_events": health_list,
        "issue_tickets": issue_list
    }

@router.put("/cameras/{camera_id}/status", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def update_camera_status(
    camera_id: int,
    status_val: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    valid_statuses = ["ONLINE", "OFFLINE", "DEGRADED", "MAINTENANCE"]
    status_val = status_val.upper()
    if status_val not in valid_statuses:
        raise HTTPException(status_code=400, detail=f"Invalid status. Must be one of {valid_statuses}")

    camera = db.query(Camera).filter(Camera.id == camera_id).first()
    if not camera:
        raise HTTPException(status_code=404, detail="Camera not found")

    old_status = camera.status
    camera.status = status_val
    camera.last_heartbeat = datetime.utcnow()

    if status_val == "OFFLINE":
        camera.fps = 0
        camera.stream_status = "UNAVAILABLE"
        camera.ai_processing_status = "PAUSED"
    elif status_val == "DEGRADED":
        camera.fps = 15
        camera.stream_status = "DEGRADED"
        camera.ai_processing_status = "ACTIVE"
    elif status_val == "ONLINE":
        if camera.fps == 0:
            camera.fps = 30
        camera.stream_status = "CONNECTED"
        camera.ai_processing_status = "ACTIVE"

    # Log health event
    health_event = CameraHealthEvent(
        camera_id=camera.id,
        event_type="STATUS_CHANGE",
        severity="WARNING" if status_val in ["OFFLINE", "DEGRADED"] else "INFO",
        description=f"Camera status changed from {old_status} to {status_val} by operator {current_user.full_name}",
        timestamp=datetime.utcnow(),
        resolved=(status_val == "ONLINE")
    )
    db.add(health_event)
    db.commit()

    log_audit(
        db,
        action="CAMERA_STATUS_MODIFIED",
        entity_type="CAMERA",
        entity_id=str(camera.id),
        details=f"Camera {camera.camera_code} status modified from {old_status} to {status_val}",
        user=current_user
    )

    return {
        "success": True,
        "camera_id": camera.id,
        "new_status": camera.status,
        "stream_status": camera.stream_status,
        "ai_processing_status": camera.ai_processing_status
    }

@router.get("/health-events", response_model=List[CameraHealthEventOut])
def get_camera_health_events(
    camera_id: Optional[int] = None,
    limit: int = 25,
    db: Session = Depends(get_db)
):
    query = db.query(CameraHealthEvent)
    if camera_id:
        query = query.filter(CameraHealthEvent.camera_id == camera_id)

    events = query.order_by(desc(CameraHealthEvent.timestamp)).limit(limit).all()
    results = []
    for e in events:
        results.append({
            "id": e.id,
            "camera_id": e.camera_id,
            "camera_code": e.camera.camera_code if e.camera else f"CAM-{e.camera_id}",
            "event_type": e.event_type,
            "severity": e.severity,
            "description": e.description,
            "timestamp": e.timestamp,
            "resolved": e.resolved
        })
    return results
