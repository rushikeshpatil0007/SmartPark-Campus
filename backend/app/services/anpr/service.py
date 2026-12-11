from typing import Dict, Any, Optional, Tuple
import datetime
from sqlalchemy.orm import Session
from sqlalchemy import desc

from backend.app.config import settings
from backend.app.models.models import AIDetectionEvent, VehicleSession, User, AuditLog, SystemSetting
from backend.app.services.anpr.base import BaseANPRProvider, ANPRDetectionResult
from backend.app.services.anpr.opencv_engine import OpenCVANPREngine
from backend.app.services.anpr.mock_provider import MockANPRProvider

class ANPRService:
    """
    Unified ANPR & Vehicle Gate Coordination Service.
    Enforces security policies, confidence thresholds, duplicate session prevention,
    and audit logging for gate clearance and license plate corrections.
    """

    def __init__(self):
        self.opencv_engine = OpenCVANPREngine()
        self.mock_provider = MockANPRProvider()

    def get_provider(self, name: Optional[str] = None) -> BaseANPRProvider:
        if name == "mock" or name == "mock_anpr":
            return self.mock_provider
        return self.opencv_engine

    def get_threshold(self, db: Session) -> float:
        """Retrieves confidence threshold from system settings with fallback to config."""
        setting = db.query(SystemSetting).filter(SystemSetting.setting_key == "ANPR_CONFIDENCE_THRESHOLD").first()
        if setting:
            try:
                return float(setting.setting_value)
            except ValueError:
                pass
        return getattr(settings, "ANPR_CONFIDENCE_THRESHOLD", 0.85)

    def set_threshold(self, db: Session, threshold: float, user: Optional[User] = None) -> float:
        """Updates confidence threshold setting."""
        threshold = max(0.50, min(0.99, float(threshold)))
        setting = db.query(SystemSetting).filter(SystemSetting.setting_key == "ANPR_CONFIDENCE_THRESHOLD").first()
        if not setting:
            setting = SystemSetting(
                setting_key="ANPR_CONFIDENCE_THRESHOLD",
                setting_value=str(threshold),
                description="Minimum OCR confidence required for automated gate clearance"
            )
            db.add(setting)
        else:
            setting.setting_value = str(threshold)
            setting.updated_at = datetime.datetime.utcnow()
        
        # Log audit
        audit = AuditLog(
            user_id=user.id if user else None,
            user_email=user.email if user else "system",
            action="ANPR_THRESHOLD_UPDATED",
            entity_type="SYSTEM",
            entity_id="ANPR_CONFIDENCE_THRESHOLD",
            details=f"ANPR confidence threshold updated to {threshold*100:.1f}%",
            timestamp=datetime.datetime.utcnow()
        )
        db.add(audit)
        db.commit()
        return threshold

    def match_registered_user(self, db: Session, plate_number: str) -> Optional[User]:
        """Finds if vehicle belongs to a registered student, faculty, or staff member."""
        if not plate_number:
            return None
        clean_plate = plate_number.replace(" ", "").upper()
        # Query matching vehicle_number
        user = db.query(User).filter(
            User.vehicle_number.ilike(f"%{clean_plate}%")
        ).first()
        return user

    def process_gate_frame(
        self,
        db: Session,
        image_bytes: Optional[bytes] = None,
        camera_id: Optional[int] = None,
        gate_name: str = "North Gate A",
        gate_type: str = "ENTRY",
        provider_name: str = "opencv",
        force_low_confidence: bool = False,
        simulated_plate: Optional[str] = None,
        current_user: Optional[User] = None
    ) -> Dict[str, Any]:
        """
        Executes full ANPR pipeline for an entry or exit gate frame:
        1. Plate detection & cropping
        2. OCR & confidence evaluation
        3. Registered vehicle lookup
        4. Session duplicate prevention (for ENTRY)
        5. Unverified release blockage (for EXIT)
        6. Persisting detection event with cropped plate URL
        """
        threshold = self.get_threshold(db)
        gate_type = gate_type.upper()
        if gate_type not in ["ENTRY", "EXIT"]:
            gate_type = "ENTRY"

        # 1. Execute detection with selected provider
        provider = self.get_provider(provider_name)
        if provider.provider_name == "mock_anpr":
            detection = provider.process_frame(
                image_bytes=image_bytes,
                confidence_threshold=threshold,
                force_low_confidence=force_low_confidence,
                plate_number=simulated_plate
            )
        else:
            if not image_bytes:
                raise ValueError("Real OpenCV ANPR requires image bytes")
            detection = provider.process_frame(
                image_bytes=image_bytes,
                confidence_threshold=threshold
            )

        detected_plate = detection.plate_number.replace(" ", "").upper()
        passed_threshold = detection.confidence >= threshold
        review_status = "VERIFIED" if passed_threshold else "PENDING_VERIFICATION"

        # 2. Check registered user
        matched_user = self.match_registered_user(db, detected_plate)
        matched_user_id = matched_user.id if matched_user else None
        matched_owner = f"{matched_user.full_name} ({matched_user.role})" if matched_user else None

        # 3. Check existing active vehicle sessions
        active_session = db.query(VehicleSession).filter(
            VehicleSession.plate_number == detected_plate,
            VehicleSession.status == "ACTIVE"
        ).order_by(desc(VehicleSession.entry_time)).first()

        can_release = True
        barrier_action = "RELEASED"
        message = ""
        session_id = None

        if gate_type == "ENTRY":
            if active_session:
                # DUPLICATE OPEN SESSION PREVENTION
                can_release = False
                barrier_action = "DUPLICATE_ENTRY_BLOCKED"
                review_status = "PENDING_VERIFICATION"
                message = (
                    f"Duplicate entry blocked: Vehicle {detected_plate} already has an active open parking session "
                    f"(Session #{active_session.session_code}, entered at {active_session.entry_gate})."
                )
            else:
                if not passed_threshold:
                    can_release = False
                    barrier_action = "LOCKED_PENDING_VERIFICATION"
                    message = f"Low OCR confidence ({detection.confidence*100:.1f}% < {threshold*100:.0f}%). Manual security verification required."
                else:
                    can_release = True
                    barrier_action = "RELEASED"
                    message = f"Vehicle {detected_plate} authorized for entry."

        elif gate_type == "EXIT":
            # STRICT REQUIREMENT: Ensure unverified OCR results do NOT automatically authorize vehicle release
            if not passed_threshold:
                can_release = False
                barrier_action = "LOCKED_PENDING_VERIFICATION"
                review_status = "PENDING_VERIFICATION"
                message = (
                    f"Exit Barrier Locked: Plate OCR confidence ({detection.confidence*100:.1f}%) is below required "
                    f"threshold ({threshold*100:.0f}%). Unverified OCR results cannot automatically authorize vehicle release. "
                    f"Security confirmation required."
                )
            elif not active_session:
                can_release = False
                barrier_action = "UNKNOWN_EXIT_FLAGGED"
                message = f"Warning: No active entry session found for vehicle {detected_plate}. Security assistance required."
            else:
                can_release = True
                barrier_action = "RELEASED"
                session_id = active_session.id
                message = f"Vehicle {detected_plate} exit verified. Active session #{active_session.session_code} eligible for clearance."

        # 4. Save AIDetectionEvent in database
        event = AIDetectionEvent(
            timestamp=datetime.datetime.utcnow(),
            camera_id=camera_id,
            gate_name=gate_name,
            gate_type=gate_type,
            detected_plate=detected_plate,
            raw_plate_ocr=detection.raw_ocr_text,
            confidence_score=detection.confidence,
            vehicle_type=detection.vehicle_type,
            bounding_box=str(detection.bounding_box),
            image_snapshot_url=detection.annotated_image_base64,
            cropped_plate_url=detection.cropped_plate_base64,
            is_simulated=detection.is_simulated,
            anpr_provider=detection.provider_name,
            review_status=review_status,
            matched_user_id=matched_user_id,
            matched_vehicle_owner=matched_owner
        )
        db.add(event)
        db.commit()
        db.refresh(event)

        # 5. Log audit entry
        audit = AuditLog(
            user_id=current_user.id if current_user else None,
            user_email=current_user.email if current_user else "anpr_gate",
            action="ANPR_GATE_EVENT",
            entity_type="DETECTION",
            entity_id=str(event.id),
            details=(
                f"Gate: {gate_name} ({gate_type}) | Plate: {detected_plate} | "
                f"Conf: {detection.confidence*100:.1f}% | Action: {barrier_action}"
            ),
            timestamp=datetime.datetime.utcnow()
        )
        db.add(audit)
        db.commit()

        return {
            "event_id": event.id,
            "detected": detection.detected,
            "plate_number": detected_plate,
            "raw_text": detection.raw_ocr_text,
            "vehicle_type": detection.vehicle_type,
            "confidence": detection.confidence,
            "confidence_threshold": threshold,
            "passed_confidence_threshold": passed_threshold,
            "review_status": review_status,
            "gate_type": gate_type,
            "gate_name": gate_name,
            "camera_id": camera_id,
            "bounding_box": detection.bounding_box,
            "plate_box": detection.plate_box,
            "is_simulated": detection.is_simulated,
            "anpr_provider": detection.provider_name,
            "processing_time_ms": detection.processing_time_ms,
            "image_data_uri": detection.annotated_image_base64,
            "cropped_plate_uri": detection.cropped_plate_base64,
            "matched_registered_user": {
                "id": matched_user.id,
                "name": matched_user.full_name,
                "role": matched_user.role,
                "department": matched_user.department
            } if matched_user else None,
            "active_session_found": bool(active_session),
            "session_id": active_session.id if active_session else None,
            "can_release": can_release,
            "barrier_action": barrier_action,
            "message": message
        }

    def verify_event(self, db: Session, event_id: int, user: User) -> AIDetectionEvent:
        """Manual security verification for low-confidence or held plate."""
        event = db.query(AIDetectionEvent).filter(AIDetectionEvent.id == event_id).first()
        if not event:
            raise ValueError(f"Detection event {event_id} not found")

        event.review_status = "VERIFIED"
        event.reviewed_by_user_id = user.id
        event.reviewed_at = datetime.datetime.utcnow()
        
        # Log audit
        audit = AuditLog(
            user_id=user.id,
            user_email=user.email,
            action="ANPR_MANUAL_VERIFIED",
            entity_type="DETECTION",
            entity_id=str(event.id),
            details=f"Detection #{event.id} plate '{event.detected_plate}' manually verified by {user.full_name}",
            timestamp=datetime.datetime.utcnow()
        )
        db.add(audit)
        db.commit()
        db.refresh(event)
        return event

    def correct_plate(
        self,
        db: Session,
        event_id: int,
        corrected_plate: str,
        reason: str,
        user: User
    ) -> AIDetectionEvent:
        """
        Manually correct misread OCR text.
        CRITICAL REQUIREMENT:
        - Preserves original raw_plate_ocr and detected_plate for audit integrity.
        - Sets corrected_plate and correction_notes.
        - Emits an immutable AuditLog entry.
        """
        event = db.query(AIDetectionEvent).filter(AIDetectionEvent.id == event_id).first()
        if not event:
            raise ValueError(f"Detection event {event_id} not found")

        clean_new_plate = corrected_plate.strip().upper().replace(" ", "")
        old_plate = event.detected_plate

        event.corrected_plate = clean_new_plate
        event.correction_notes = reason
        event.review_status = "CORRECTED"
        event.reviewed_by_user_id = user.id
        event.reviewed_at = datetime.datetime.utcnow()

        # Update registered user match if new plate matches a user
        matched_user = self.match_registered_user(db, clean_new_plate)
        if matched_user:
            event.matched_user_id = matched_user.id
            event.matched_vehicle_owner = f"{matched_user.full_name} ({matched_user.role})"

        # Write audit log preserving original detection
        audit = AuditLog(
            user_id=user.id,
            user_email=user.email,
            action="PLATE_CORRECTED",
            entity_type="DETECTION",
            entity_id=str(event.id),
            details=(
                f"ANPR Event #{event.id} plate corrected from '{old_plate}' (raw: '{event.raw_plate_ocr}') "
                f"to '{clean_new_plate}'. Reason: {reason}. Officer: {user.full_name}"
            ),
            timestamp=datetime.datetime.utcnow()
        )
        db.add(audit)
        db.commit()
        db.refresh(event)
        return event

anpr_service = ANPRService()
