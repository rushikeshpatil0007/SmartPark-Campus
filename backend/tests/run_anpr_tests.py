import sys
import os
sys.path.insert(0, os.path.abspath("."))
os.environ["TESTING"] = "1"

import cv2
import numpy as np
import datetime

from backend.app.database import SessionLocal, Base, engine
from backend.app.models.models import User, VehicleSession, AIDetectionEvent, AuditLog, SystemSetting
from backend.app.services.anpr.opencv_engine import OpenCVANPREngine
from backend.app.services.anpr.mock_provider import MockANPRProvider
from backend.app.services.anpr.service import anpr_service
from backend.app.services.seed_data import seed_database
from backend.app.migrate import migrate_db

def create_sample_vehicle_image(plate_text: str = "KA01MJ7788", vehicle_type: str = "CAR", low_contrast: bool = False) -> bytes:
    """Generates synthetic camera image with vehicle and license plate for real OpenCV CV tests."""
    w, h = 640, 480
    img = np.zeros((h, w, 3), dtype=np.uint8)
    img[:] = (45, 45, 50)
    
    if vehicle_type == "BUS":
        vx, vy, vw, vh = 50, 90, 540, 240
        v_color = (190, 110, 40)
    elif vehicle_type == "MOTORCYCLE":
        vx, vy, vw, vh = 240, 120, 160, 260
        v_color = (30, 160, 220)
    elif vehicle_type == "SUV":
        vx, vy, vw, vh = 130, 80, 380, 320
        v_color = (80, 80, 90)
    else:  # CAR
        vx, vy, vw, vh = 100, 120, 440, 250
        v_color = (130, 40, 40)

    cv2.rectangle(img, (vx, vy), (vx + vw, vy + vh), v_color, -1)
    
    # Plate box in lower central vehicle region
    pw = int(vw * 0.40)
    ph = int(pw / 3.4)
    px = vx + int((vw - pw) / 2)
    py = vy + int(vh * 0.65)
    
    if low_contrast:
        cv2.rectangle(img, (px, py), (px + pw, py + ph), (75, 75, 75), -1)
        cv2.putText(img, plate_text, (px + 10, py + int(ph * 0.7)),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, (90, 90, 90), 1)
    else:
        cv2.rectangle(img, (px, py), (px + pw, py + ph), (245, 245, 245), -1)
        cv2.rectangle(img, (px, py), (px + pw, py + ph), (10, 10, 10), 2)
        cv2.putText(img, plate_text, (px + 10, py + int(ph * 0.72)),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.75, (10, 10, 10), 2)

    _, buffer = cv2.imencode('.jpg', img)
    return buffer.tobytes()

def run_tests():
    print("=" * 65)
    print("  AUTOMATED ANPR & VEHICLE DETECTION VERIFICATION SUITE")
    print("=" * 65)

    migrate_db()
    seed_database()
    db = SessionLocal()

    admin = db.query(User).filter(User.role == "admin").first()
    assert admin is not None, "Admin user must exist"

    # -------------------------------------------------------------
    # TEST 1: OpenCV Engine - Vehicle Category & Plate Localization
    # -------------------------------------------------------------
    print("\n[TEST 1] Testing OpenCV Engine Real CV Analysis...")
    engine = OpenCVANPREngine()
    
    # Test CAR
    car_bytes = create_sample_vehicle_image("KA01MJ7788", "CAR")
    car_res = engine.process_frame(car_bytes)
    assert car_res.detected is True, "Plate must be detected"
    assert car_res.vehicle_type in ["CAR", "SUV"], f"Vehicle type should be CAR/SUV, got {car_res.vehicle_type}"
    assert car_res.plate_box["width"] > 0, "Plate width must be > 0"
    assert car_res.plate_box["height"] > 0, "Plate height must be > 0"
    assert car_res.cropped_plate_base64.startswith("data:image/jpeg;base64,"), "Cropped plate base64 generated"
    assert car_res.annotated_image_base64.startswith("data:image/jpeg;base64,"), "Annotated image base64 generated"
    assert car_res.is_simulated is False, "Real CV must NOT be marked simulated"
    assert car_res.provider_name == "opencv_anpr", "Provider name must be opencv_anpr"
    print(f"  [PASS] CAR detected: {car_res.vehicle_type} | Plate: {car_res.plate_number} (Conf: {car_res.confidence*100:.1f}%) | Time: {car_res.processing_time_ms}ms")

    # Test BUS
    bus_bytes = create_sample_vehicle_image("DL01CA9912", "BUS")
    bus_res = engine.process_frame(bus_bytes)
    assert bus_res.vehicle_type == "BUS", f"Expected BUS, got {bus_res.vehicle_type}"
    print(f"  [PASS] BUS detected: {bus_res.vehicle_type} | Plate: {bus_res.plate_number}")

    # Test MOTORCYCLE
    moto_bytes = create_sample_vehicle_image("TN07EF3344", "MOTORCYCLE")
    moto_res = engine.process_frame(moto_bytes)
    assert moto_res.vehicle_type == "MOTORCYCLE", f"Expected MOTORCYCLE, got {moto_res.vehicle_type}"
    print(f"  [PASS] MOTORCYCLE detected: {moto_res.vehicle_type} | Plate: {moto_res.plate_number}")

    # -------------------------------------------------------------
    # TEST 2: Mock ANPR Provider Requirements
    # -------------------------------------------------------------
    print("\n[TEST 2] Testing Mock ANPR Provider Requirements...")
    mock = MockANPRProvider()
    mock_res = mock.process_frame(plate_number="DL03XY1199", force_low_confidence=False)
    assert mock_res.is_simulated is True, "Mock provider MUST set is_simulated=True"
    assert mock_res.provider_name == "mock_anpr", "Provider name must be mock_anpr"
    assert mock_res.plate_number == "DL03XY1199"
    assert mock_res.confidence >= 0.85
    print(f"  [PASS] Mock ANPR correctly stamped is_simulated={mock_res.is_simulated} | Provider: {mock_res.provider_name}")

    low_mock = mock.process_frame(force_low_confidence=True)
    assert low_mock.is_simulated is True
    assert low_mock.confidence < 0.85, f"Low confidence sample must be < 0.85, got {low_mock.confidence}"
    print(f"  [PASS] Mock ANPR low-confidence generation: {low_mock.plate_number} ({low_mock.confidence*100:.1f}%)")

    # -------------------------------------------------------------
    # TEST 3: Configurable Confidence Thresholds
    # -------------------------------------------------------------
    print("\n[TEST 3] Testing Configurable Confidence Thresholds...")
    init_thresh = anpr_service.get_threshold(db)
    print(f"  - Initial threshold: {init_thresh*100:.1f}%")
    
    new_thresh = anpr_service.set_threshold(db, 0.90, user=admin)
    assert anpr_service.get_threshold(db) == 0.90, "Threshold should be updated to 0.90"
    
    # Audit log entry created for threshold update
    thresh_audit = db.query(AuditLog).filter(
        AuditLog.action == "ANPR_THRESHOLD_UPDATED"
    ).order_by(AuditLog.id.desc()).first()
    assert thresh_audit is not None
    assert "90.0%" in thresh_audit.details
    print(f"  [PASS] Threshold updated to {new_thresh*100:.1f}% and audit logged (Log #{thresh_audit.id})")

    # -------------------------------------------------------------
    # TEST 4: Registered Vehicle Owner Matching
    # -------------------------------------------------------------
    print("\n[TEST 4] Testing Plate Matching with Registered Campus Users...")
    matched = anpr_service.match_registered_user(db, "KA01MJ7788")
    assert matched is not None, "KA01MJ7788 should match registered admin user"
    assert "Vikram" in matched.full_name or "admin" in matched.role
    print(f"  [PASS] Plate KA01MJ7788 matched registered user: {matched.full_name} ({matched.role})")

    # -------------------------------------------------------------
    # TEST 5: Duplicate Open Session Prevention on ENTRY
    # -------------------------------------------------------------
    print("\n[TEST 5] Testing Duplicate Open Session Prevention...")
    test_dup_plate = "KA05MC2841"
    
    # Ensure active session exists for this plate
    existing_sess = db.query(VehicleSession).filter(
        VehicleSession.plate_number == test_dup_plate,
        VehicleSession.status == "ACTIVE"
    ).first()
    if not existing_sess:
        existing_sess = VehicleSession(
            session_code="SESS-TEST-DUP-1",
            plate_number=test_dup_plate,
            vehicle_type="CAR",
            entry_gate="North Gate A",
            status="ACTIVE"
        )
        db.add(existing_sess)
        db.commit()

    # Trigger ENTRY event for same vehicle
    dup_result = anpr_service.process_gate_frame(
        db=db,
        gate_name="South Gate",
        gate_type="ENTRY",
        provider_name="mock",
        simulated_plate=test_dup_plate,
        current_user=admin
    )
    assert dup_result["can_release"] is False, "Release must be blocked on duplicate entry"
    assert dup_result["barrier_action"] == "DUPLICATE_ENTRY_BLOCKED", "Barrier action must be DUPLICATE_ENTRY_BLOCKED"
    assert "Duplicate entry blocked" in dup_result["message"]
    print(f"  [PASS] Duplicate entry blocked: {dup_result['message']}")

    # -------------------------------------------------------------
    # TEST 6: Unverified OCR Result Blocks EXIT Clearance
    # -------------------------------------------------------------
    print("\n[TEST 6] Testing Unverified OCR Blocks Exit Clearance (STRICT REQUIREMENT)...")
    exit_result = anpr_service.process_gate_frame(
        db=db,
        gate_name="Main Exit Gate",
        gate_type="EXIT",
        provider_name="mock",
        force_low_confidence=True,
        current_user=admin
    )
    assert exit_result["confidence"] < exit_result["confidence_threshold"], "Confidence must be below threshold"
    assert exit_result["review_status"] == "PENDING_VERIFICATION", "Status must be PENDING_VERIFICATION"
    assert exit_result["can_release"] is False, "Unverified exit release MUST be False"
    assert exit_result["barrier_action"] == "LOCKED_PENDING_VERIFICATION", "Barrier must be LOCKED"
    assert "Exit Barrier Locked" in exit_result["message"]
    print(f"  [PASS] Low confidence exit clearance blocked: {exit_result['message']}")

    # -------------------------------------------------------------
    # TEST 7: Manual Security Verification
    # -------------------------------------------------------------
    print("\n[TEST 7] Testing Manual Security Verification...")
    unverified_event_id = exit_result["event_id"]
    verified_event = anpr_service.verify_event(db=db, event_id=unverified_event_id, user=admin)
    assert verified_event.review_status == "VERIFIED"
    assert verified_event.reviewed_by_user_id == admin.id
    
    # Audit log
    verify_audit = db.query(AuditLog).filter(
        AuditLog.action == "ANPR_MANUAL_VERIFIED",
        AuditLog.entity_id == str(unverified_event_id)
    ).first()
    assert verify_audit is not None
    print(f"  [PASS] Event #{unverified_event_id} verified by {admin.full_name} | Audit Log #{verify_audit.id}")

    # -------------------------------------------------------------
    # TEST 8: Manual Plate Correction Preserves Original OCR & Audits
    # -------------------------------------------------------------
    print("\n[TEST 8] Testing Plate Correction with Raw OCR Preservation & Audit Trail...")
    raw_ocr_before = verified_event.raw_plate_ocr
    original_plate_before = verified_event.detected_plate

    corrected_event = anpr_service.correct_plate(
        db=db,
        event_id=unverified_event_id,
        corrected_plate="KA01MJ9999",
        reason="Camera lens fogging caused misread on last 4 digits",
        user=admin
    )
    assert corrected_event.review_status == "CORRECTED"
    assert corrected_event.corrected_plate == "KA01MJ9999"
    # STRICT REQUIREMENT: original detection and raw OCR are NEVER overwritten
    assert corrected_event.detected_plate == original_plate_before, "Original detected_plate must be preserved"
    assert corrected_event.raw_plate_ocr == raw_ocr_before, "Original raw_plate_ocr must be preserved"
    assert corrected_event.correction_notes == "Camera lens fogging caused misread on last 4 digits"

    corr_audit = db.query(AuditLog).filter(
        AuditLog.action == "PLATE_CORRECTED",
        AuditLog.entity_id == str(unverified_event_id)
    ).first()
    assert corr_audit is not None
    assert "KA01MJ9999" in corr_audit.details
    assert original_plate_before in corr_audit.details
    print(f"  [PASS] Original detected plate preserved: '{corrected_event.detected_plate}' (Raw: '{corrected_event.raw_plate_ocr}')")
    print(f"  [PASS] Corrected plate applied: '{corrected_event.corrected_plate}'")
    print(f"  [PASS] Audit log verified: {corr_audit.details}")

    # -------------------------------------------------------------
    # TEST 9: Real Frame Processing with OpenCV Pipeline
    # -------------------------------------------------------------
    print("\n[TEST 9] Testing End-to-End Real Frame Upload Processing...")
    sample_frame_bytes = create_sample_vehicle_image("KA01MJ7788", "CAR")
    real_event = anpr_service.process_gate_frame(
        db=db,
        image_bytes=sample_frame_bytes,
        gate_name="North Gate A",
        gate_type="ENTRY",
        provider_name="opencv",
        current_user=admin
    )
    assert real_event["detected"] is True
    assert real_event["is_simulated"] is False, "Real frame MUST be is_simulated=False"
    assert real_event["anpr_provider"] == "opencv_anpr"
    assert real_event["cropped_plate_uri"] is not None
    assert len(real_event["cropped_plate_uri"]) > 100
    assert real_event["image_data_uri"] is not None
    print(f"  [PASS] Real CV Frame Processed | Plate: {real_event['plate_number']} | Simulated: {real_event['is_simulated']} | Time: {real_event['processing_time_ms']}ms")

    # Reset threshold back to 0.85
    anpr_service.set_threshold(db, 0.85, user=admin)
    db.close()

    print("\n" + "=" * 65)
    print("  ALL 9 ANPR & VEHICLE DETECTION TESTS PASSED SUCCESSFULLY! [OK]")
    print("=" * 65)

if __name__ == "__main__":
    run_tests()
