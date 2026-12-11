import os
import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

# Set testing flag
os.environ["TESTING"] = "1"

from backend.app.main import app
from backend.app.database import SessionLocal
from backend.app.models.models import User, VehicleSession, AIDetectionEvent, AuditLog, SystemSetting
from backend.app.services.anpr.opencv_engine import OpenCVANPREngine
from backend.app.services.anpr.mock_provider import MockANPRProvider
from backend.app.services.anpr.service import anpr_service
from backend.app.api.deps import create_access_token

client = TestClient(app)

def create_sample_vehicle_image(plate_text: str = "KA01MJ7788", vehicle_type: str = "CAR", low_contrast: bool = False) -> bytes:
    """Generates a realistic test vehicle image with a visible license plate for testing OpenCV pipeline."""
    w, h = 640, 480
    img = np.zeros((h, w, 3), dtype=np.uint8)
    
    # Campus background
    img[:] = (50, 50, 55)
    
    # Vehicle body
    if vehicle_type == "BUS":
        # Wide aspect ratio
        vx, vy, vw, vh = 60, 100, 520, 250
        v_color = (180, 100, 40)
    elif vehicle_type == "MOTORCYCLE":
        # Narrow aspect ratio
        vx, vy, vw, vh = 240, 120, 160, 260
        v_color = (30, 160, 220)
    elif vehicle_type == "SUV":
        # Taller profile
        vx, vy, vw, vh = 140, 90, 360, 310
        v_color = (80, 80, 90)
    else: # CAR
        vx, vy, vw, vh = 120, 130, 400, 240
        v_color = (120, 40, 40)

    cv2.rectangle(img, (vx, vy), (vx + vw, vy + vh), v_color, -1)
    
    # License plate banner in lower center
    pw = int(vw * 0.42)
    ph = int(pw / 3.2)
    px = vx + int((vw - pw) / 2)
    py = vy + int(vh * 0.65)
    
    if low_contrast:
        # Dark blurry plate
        cv2.rectangle(img, (px, py), (px + pw, py + ph), (70, 70, 70), -1)
        cv2.putText(img, plate_text, (px + 10, py + int(ph * 0.7)),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, (90, 90, 90), 1)
    else:
        # High contrast white plate with black characters
        cv2.rectangle(img, (px, py), (px + pw, py + ph), (240, 240, 240), -1)
        cv2.rectangle(img, (px, py), (px + pw, py + ph), (10, 10, 10), 2)
        cv2.putText(img, plate_text, (px + 12, py + int(ph * 0.72)),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.75, (10, 10, 10), 2)

    _, buffer = cv2.imencode('.jpg', img)
    return buffer.tobytes()

@pytest.fixture
def auth_headers():
    db = SessionLocal()
    admin = db.query(User).filter(User.role == "admin").first()
    db.close()
    token = create_access_token(data={"sub": admin.email, "role": admin.role})
    return {"Authorization": f"Bearer {token}"}

def test_opencv_engine_classification_and_crop():
    """Test 1: OpenCV Engine detects vehicle category, plate box, and crops plate."""
    engine = OpenCVANPREngine()
    
    # Test CAR
    car_bytes = create_sample_vehicle_image("KA01MJ7788", "CAR")
    result = engine.process_frame(car_bytes, confidence_threshold=0.85)
    assert result.detected is True
    assert result.vehicle_type in ["CAR", "SUV"]
    assert result.plate_box["width"] > 0
    assert result.plate_box["height"] > 0
    assert result.cropped_plate_base64 is not None
    assert result.is_simulated is False
    assert result.provider_name == "opencv_anpr"

    # Test BUS
    bus_bytes = create_sample_vehicle_image("DL01CA9912", "BUS")
    bus_result = engine.process_frame(bus_bytes)
    assert bus_result.vehicle_type == "BUS"

def test_mock_provider():
    """Test 2: Mock provider generates simulated event stamped is_simulated=True."""
    mock = MockANPRProvider()
    res = mock.process_frame(force_low_confidence=False, plate_number="DL03XY1199")
    assert res.is_simulated is True
    assert res.provider_name == "mock_anpr"
    assert res.plate_number == "DL03XY1199"
    assert res.confidence >= 0.85

    # Force low confidence
    low_res = mock.process_frame(force_low_confidence=True)
    assert low_res.confidence < 0.85
    assert low_res.is_simulated is True

def test_registered_vehicle_matching(auth_headers):
    """Test 3: ANPR matches plate against registered campus users."""
    db = SessionLocal()
    # Check if a user with vehicle number exists, or create test faculty
    test_plate = "KA01MJ7788"
    user = db.query(User).filter(User.vehicle_number == test_plate).first()
    if not user:
        user = User(
            email="test_driver@campus.edu",
            full_name="Prof. Sharma",
            role="faculty",
            vehicle_number=test_plate
        )
        db.add(user)
        db.commit()
    db.close()

    resp = client.post(
        "/api/ai/mock-detect",
        params={"gate_name": "North Gate A", "gate_type": "ENTRY", "plate_number": test_plate},
        headers=auth_headers
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["matched_registered_user"] is not None
    assert "Sharma" in data["matched_registered_user"]["name"]

def test_duplicate_entry_session_prevention(auth_headers):
    """Test 4: ANPR prevents duplicate open parking sessions on ENTRY."""
    db = SessionLocal()
    plate = "KA05MC2841"
    
    # Ensure active session exists
    session = db.query(VehicleSession).filter(
        VehicleSession.plate_number == plate,
        VehicleSession.status == "ACTIVE"
    ).first()
    if not session:
        session = VehicleSession(
            session_code="TEST-SESS-99",
            plate_number=plate,
            vehicle_type="CAR",
            entry_gate="North Gate A",
            status="ACTIVE"
        )
        db.add(session)
        db.commit()
    db.close()

    # Attempt another ENTRY detection for same plate
    resp = client.post(
        "/api/ai/mock-detect",
        params={"gate_name": "South Gate B", "gate_type": "ENTRY", "plate_number": plate},
        headers=auth_headers
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["barrier_action"] == "DUPLICATE_ENTRY_BLOCKED"
    assert data["can_release"] is False
    assert "Duplicate entry blocked" in data["message"]

def test_unverified_ocr_blocks_exit_clearance(auth_headers):
    """Test 5: STRICT REQUIREMENT - Unverified OCR results do NOT automatically authorize vehicle release."""
    resp = client.post(
        "/api/ai/mock-detect",
        params={
            "gate_name": "Main Exit Gate",
            "gate_type": "EXIT",
            "force_low_confidence": True
        },
        headers=auth_headers
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["confidence"] < data["confidence_threshold"]
    assert data["review_status"] == "PENDING_VERIFICATION"
    assert data["can_release"] is False
    assert data["barrier_action"] == "LOCKED_PENDING_VERIFICATION"
    assert "Exit Barrier Locked" in data["message"]

def test_manual_verification_workflow(auth_headers):
    """Test 6: Manual verification clears a pending event and updates status."""
    # First create low-confidence event
    create_resp = client.post(
        "/api/ai/mock-detect",
        params={"gate_name": "East Gate", "gate_type": "ENTRY", "force_low_confidence": True},
        headers=auth_headers
    )
    event_id = create_resp.json()["event_id"]
    assert create_resp.json()["review_status"] == "PENDING_VERIFICATION"

    # Security verifies event
    verify_resp = client.post(f"/api/ai/events/{event_id}/verify", headers=auth_headers)
    assert verify_resp.status_code == 200
    assert verify_resp.json()["review_status"] == "VERIFIED"

    # Confirm in DB
    db = SessionLocal()
    evt = db.query(AIDetectionEvent).filter(AIDetectionEvent.id == event_id).first()
    assert evt.review_status == "VERIFIED"
    assert evt.reviewed_by_user_id is not None
    db.close()

def test_plate_correction_preserves_original_ocr_and_audits(auth_headers):
    """Test 7: Manual correction preserves raw_plate_ocr and writes immutable AuditLog."""
    create_resp = client.post(
        "/api/ai/mock-detect",
        params={"gate_name": "North Gate A", "gate_type": "ENTRY", "force_low_confidence": True},
        headers=auth_headers
    )
    event_id = create_resp.json()["event_id"]
    raw_ocr = create_resp.json()["raw_text"]

    # Officer corrects plate
    corrected_payload = {
        "corrected_plate": "KA01MJ9999",
        "reason": "Glare on camera lens obscured last digit"
    }
    correct_resp = client.post(
        f"/api/ai/events/{event_id}/correct",
        json=corrected_payload,
        headers=auth_headers
    )
    assert correct_resp.status_code == 200
    c_data = correct_resp.json()
    assert c_data["corrected_plate"] == "KA01MJ9999"
    assert c_data["raw_ocr"] == raw_ocr

    # Verify audit log exists
    db = SessionLocal()
    audit = db.query(AuditLog).filter(
        AuditLog.action == "PLATE_CORRECTED",
        AuditLog.entity_id == str(event_id)
    ).first()
    assert audit is not None
    assert "KA01MJ9999" in audit.details
    assert raw_ocr in audit.details
    db.close()

def test_configurable_confidence_threshold(auth_headers):
    """Test 8: Threshold can be inspected and updated dynamically."""
    get_resp = client.get("/api/ai/config")
    assert get_resp.status_code == 200
    orig_threshold = get_resp.json()["confidence_threshold"]

    # Update threshold to 0.92
    put_resp = client.put(
        "/api/ai/config",
        json={"confidence_threshold": 0.92},
        headers=auth_headers
    )
    assert put_resp.status_code == 200
    assert put_resp.json()["confidence_threshold"] == 0.92

    # Reset back
    client.put(
        "/api/ai/config",
        json={"confidence_threshold": orig_threshold},
        headers=auth_headers
    )

def test_real_image_upload_endpoint(auth_headers):
    """Test 9: Process-frame endpoint accepts real image bytes, performs real CV, returns result."""
    img_bytes = create_sample_vehicle_image("KA01MJ7788", "CAR")
    files = {"file": ("test_car.jpg", img_bytes, "image/jpeg")}
    
    resp = client.post(
        "/api/ai/process-frame",
        files=files,
        data={"gate_name": "North Gate A", "gate_type": "ENTRY", "provider": "opencv"},
        headers=auth_headers
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["detected"] is True
    assert data["is_simulated"] is False
    assert data["anpr_provider"] == "opencv_anpr"
    assert data["image_data_uri"] is not None
    assert data["cropped_plate_uri"] is not None
    assert data["processing_time_ms"] > 0
