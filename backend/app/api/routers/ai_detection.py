from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query, status, Body
from sqlalchemy.orm import Session
from sqlalchemy import desc, or_
from typing import List, Optional, Dict, Any
from datetime import datetime

from backend.app.database import get_db
from backend.app.models.models import AIDetectionEvent, Camera, User, SystemSetting
from backend.app.schemas.schemas import (
    AIDetectionEventOut,
    AIDetectionUploadResult,
    ANPRProcessResult,
    PlateCorrectionRequest,
    ANPRConfigRequest,
    ANPRConfigOut
)
from backend.app.services.anpr.service import anpr_service
from backend.app.services.anpr.opencv_engine import OpenCVANPREngine
from backend.app.api.deps import get_current_user, require_roles, log_audit

router = APIRouter(prefix="/ai", tags=["AI Detection & ANPR"])


@router.get("/config", response_model=ANPRConfigOut)
def get_anpr_config(db: Session = Depends(get_db)):
    """Fetches active ANPR confidence threshold and supported vehicle categories."""
    threshold = anpr_service.get_threshold(db)
    return ANPRConfigOut(
        confidence_threshold=threshold,
        supported_vehicle_types=OpenCVANPREngine.SUPPORTED_VEHICLE_TYPES,
        default_provider="opencv"
    )


@router.put("/config", response_model=ANPRConfigOut, dependencies=[Depends(require_roles(["admin", "security"]))])
def update_anpr_config(
    payload: ANPRConfigRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Updates the minimum confidence threshold required for automated barrier clearance."""
    new_threshold = anpr_service.set_threshold(db, payload.confidence_threshold, user=current_user)
    return ANPRConfigOut(
        confidence_threshold=new_threshold,
        supported_vehicle_types=OpenCVANPREngine.SUPPORTED_VEHICLE_TYPES,
        default_provider="opencv"
    )


@router.get("/events", response_model=dict)
def get_ai_events(
    is_simulated: Optional[bool] = None,
    review_status: Optional[str] = None,
    gate_type: Optional[str] = None,
    gate_name: Optional[str] = None,
    plate_search: Optional[str] = None,
    page: int = Query(1, ge=1),
    limit: int = Query(15, ge=1, le=100),
    db: Session = Depends(get_db)
):
    """Lists historical and live AI vehicle detection events with pagination and filtering."""
    query = db.query(AIDetectionEvent)

    if is_simulated is not None:
        query = query.filter(AIDetectionEvent.is_simulated == is_simulated)
    if review_status and review_status != "ALL":
        query = query.filter(AIDetectionEvent.review_status == review_status)
    if gate_type and gate_type != "ALL":
        query = query.filter(AIDetectionEvent.gate_type == gate_type.upper())
    if gate_name:
        query = query.filter(AIDetectionEvent.gate_name.ilike(f"%{gate_name}%"))
    if plate_search:
        clean = plate_search.strip()
        query = query.filter(
            or_(
                AIDetectionEvent.detected_plate.ilike(f"%{clean}%"),
                AIDetectionEvent.corrected_plate.ilike(f"%{clean}%"),
                AIDetectionEvent.raw_plate_ocr.ilike(f"%{clean}%")
            )
        )

    total = query.count()
    events = query.order_by(desc(AIDetectionEvent.timestamp)).offset((page - 1) * limit).limit(limit).all()

    return {
        "items": [
            {
                "id": e.id,
                "timestamp": e.timestamp,
                "camera_id": e.camera_id,
                "gate_name": e.gate_name,
                "gate_type": e.gate_type or "ENTRY",
                "detected_plate": e.detected_plate,
                "raw_plate_ocr": e.raw_plate_ocr,
                "confidence_score": e.confidence_score,
                "vehicle_type": e.vehicle_type,
                "bounding_box": e.bounding_box,
                "image_snapshot_url": e.image_snapshot_url,
                "cropped_plate_url": e.cropped_plate_url,
                "is_simulated": e.is_simulated,
                "anpr_provider": e.anpr_provider or "opencv_anpr",
                "review_status": e.review_status,
                "corrected_plate": e.corrected_plate,
                "correction_notes": e.correction_notes,
                "matched_user_id": e.matched_user_id,
                "matched_vehicle_owner": e.matched_vehicle_owner,
                "reviewed_by_user_id": e.reviewed_by_user_id,
                "reviewed_at": e.reviewed_at
            }
            for e in events
        ],
        "total": total,
        "page": page,
        "limit": limit
    }


@router.get("/events/{event_id}", response_model=dict)
def get_ai_event_detail(event_id: int, db: Session = Depends(get_db)):
    event = db.query(AIDetectionEvent).filter(AIDetectionEvent.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Detection event not found")
    
    return {
        "id": event.id,
        "timestamp": event.timestamp,
        "camera_id": event.camera_id,
        "gate_name": event.gate_name,
        "gate_type": event.gate_type or "ENTRY",
        "detected_plate": event.detected_plate,
        "raw_plate_ocr": event.raw_plate_ocr,
        "confidence_score": event.confidence_score,
        "vehicle_type": event.vehicle_type,
        "bounding_box": event.bounding_box,
        "image_snapshot_url": event.image_snapshot_url,
        "cropped_plate_url": event.cropped_plate_url,
        "is_simulated": event.is_simulated,
        "anpr_provider": event.anpr_provider or "opencv_anpr",
        "review_status": event.review_status,
        "corrected_plate": event.corrected_plate,
        "correction_notes": event.correction_notes,
        "matched_user_id": event.matched_user_id,
        "matched_vehicle_owner": event.matched_vehicle_owner,
        "reviewed_by_user_id": event.reviewed_by_user_id,
        "reviewed_at": event.reviewed_at
    }


@router.post("/process-frame", response_model=ANPRProcessResult)
async def process_camera_frame(
    file: UploadFile = File(...),
    camera_id: Optional[int] = None,
    gate_name: str = "North Gate A",
    gate_type: str = "ENTRY",
    provider: str = "opencv",
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Executes real ANPR on uploaded camera frame or image file:
    - Detects vehicle category (Car, Motorcycle, Bus, SUV, etc.)
    - Localizes & crops plate region
    - Runs OCR & calculates confidence score
    - Matches registered vehicle owners
    - Enforces duplicate open session prevention on ENTRY
    - Enforces barrier hold on unverified EXIT (no auto-release)
    - Marks is_simulated=False
    """
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Uploaded file must be a valid image (JPEG, PNG)")

    image_bytes = await file.read()
    if not image_bytes or len(image_bytes) < 100:
        raise HTTPException(status_code=400, detail="Uploaded file is empty or unreadable")

    try:
        result = anpr_service.process_gate_frame(
            db=db,
            image_bytes=image_bytes,
            camera_id=camera_id,
            gate_name=gate_name,
            gate_type=gate_type,
            provider_name=provider,
            current_user=current_user
        )
        return result
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"ANPR Engine Error: {str(e)}")


@router.post("/upload", response_model=ANPRProcessResult)
async def upload_image_for_detection(
    file: UploadFile = File(...),
    camera_id: Optional[int] = None,
    gate_name: str = "North Gate A",
    gate_type: str = "ENTRY",
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Alias for /process-frame for rapid integration."""
    return await process_camera_frame(
        file=file,
        camera_id=camera_id,
        gate_name=gate_name,
        gate_type=gate_type,
        provider="opencv",
        db=db,
        current_user=current_user
    )


@router.post("/mock-detect", response_model=ANPRProcessResult, dependencies=[Depends(require_roles(["admin", "security"]))])
def trigger_mock_detection(
    gate_name: str = Query("North Gate A"),
    gate_type: str = Query("ENTRY"),
    force_low_confidence: bool = Query(False),
    plate_number: Optional[str] = Query(None),
    vehicle_type: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Triggers simulated ANPR detection using Mock Provider for local testing without physical cameras.
    STRICT REQUIREMENT: Always tagged as is_simulated=True and anpr_provider="mock_anpr".
    """
    result = anpr_service.process_gate_frame(
        db=db,
        image_bytes=None,
        camera_id=None,
        gate_name=gate_name,
        gate_type=gate_type,
        provider_name="mock",
        force_low_confidence=force_low_confidence,
        simulated_plate=plate_number,
        current_user=current_user
    )
    return result


@router.post("/simulate", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def legacy_simulate(
    gate_name: str = "North Gate A",
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Backward compatibility wrapper for legacy simulation trigger."""
    result = anpr_service.process_gate_frame(
        db=db,
        gate_name=gate_name,
        gate_type="ENTRY",
        provider_name="mock",
        current_user=current_user
    )
    return {
        "success": True,
        "message": "Simulated vehicle detection generated and logged with is_simulated=True tag.",
        "detection": result
    }


@router.post("/events/{event_id}/verify", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def verify_detection_event(
    event_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Security officer verification for low-confidence or held detection.
    Authorizes vehicle release if previously blocked.
    """
    try:
        updated_event = anpr_service.verify_event(db=db, event_id=event_id, user=current_user)
        return {
            "success": True,
            "message": f"Event #{event_id} verified by {current_user.full_name}",
            "review_status": updated_event.review_status,
            "event_id": updated_event.id
        }
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.post("/events/{event_id}/correct", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def correct_detection_plate(
    event_id: int,
    payload: PlateCorrectionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Corrects misread plate string.
    CRITICAL AUDIT REQUIREMENT:
    - Preserves raw_plate_ocr and original detected_plate.
    - Saves corrected_plate and correction_notes.
    - Emits immutable AuditLog record.
    """
    if not payload.corrected_plate or not payload.corrected_plate.strip():
        raise HTTPException(status_code=400, detail="Corrected plate text cannot be empty")

    try:
        updated_event = anpr_service.correct_plate(
            db=db,
            event_id=event_id,
            corrected_plate=payload.corrected_plate,
            reason=payload.reason,
            user=current_user
        )
        return {
            "success": True,
            "message": "Plate corrected successfully. Original OCR raw preserved in audit logs.",
            "event_id": updated_event.id,
            "original_plate": updated_event.detected_plate,
            "raw_ocr": updated_event.raw_plate_ocr,
            "corrected_plate": updated_event.corrected_plate,
            "review_status": updated_event.review_status,
            "matched_owner": updated_event.matched_vehicle_owner
        }
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.post("/events/{event_id}/reject", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def reject_detection_event(
    event_id: int,
    reason: str = Query("False positive / non-vehicle detection"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Rejects false-positive detection event."""
    event = db.query(AIDetectionEvent).filter(AIDetectionEvent.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Detection event not found")

    event.review_status = "REJECTED"
    event.correction_notes = reason
    event.reviewed_by_user_id = current_user.id
    event.reviewed_at = datetime.utcnow()
    db.commit()

    log_audit(
        db,
        action="ANPR_EVENT_REJECTED",
        entity_type="DETECTION",
        entity_id=str(event.id),
        details=f"Event #{event.id} ({event.detected_plate}) rejected: {reason}",
        user=current_user
    )

    return {"success": True, "event_id": event.id, "review_status": "REJECTED"}


@router.post("/events/{event_id}/review", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def review_ai_event(
    event_id: int,
    action: str = Query(..., pattern="^(VERIFIED|CORRECTED|REJECTED)$"),
    correction: Optional[PlateCorrectionRequest] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Unified review endpoint supporting VERIFIED, CORRECTED, and REJECTED actions."""
    if action == "VERIFIED":
        return verify_detection_event(event_id=event_id, db=db, current_user=current_user)
    elif action == "CORRECTED":
        if not correction:
            raise HTTPException(status_code=400, detail="Correction body required for action CORRECTED")
        return correct_detection_plate(event_id=event_id, payload=correction, db=db, current_user=current_user)
    elif action == "REJECTED":
        reason = correction.reason if correction else "Rejected by operator"
        return reject_detection_event(event_id=event_id, reason=reason, db=db, current_user=current_user)
