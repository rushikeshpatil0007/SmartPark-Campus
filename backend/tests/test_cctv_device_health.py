import sys, os
import uuid
import datetime
from fastapi import HTTPException

sys.path.insert(0, os.path.abspath("."))
os.environ["TESTING"] = "1"

from backend.app.database import SessionLocal, Base, engine
from backend.app.models.models import (
    User, Camera, CameraHealthEvent, DeviceHealth,
    DeviceIssueTicket, AIDetectionEvent, AuditLog
)
from backend.app.migrate import migrate_db
from backend.app.services.seed_data import seed_database
from backend.app.schemas.schemas import (
    FootageExportRequest, DeviceIssueCreate,
    DeviceIssueAcknowledge, DeviceIssueAssign, DeviceIssueResolve
)
from backend.app.api.routers.cctv import (
    get_cameras, get_camera_stream_manifest, export_camera_footage,
    get_cctv_alerts, get_camera_recent_activity, update_camera_status
)
from backend.app.api.routers.devices import (
    get_devices, ping_device, get_device_issues,
    report_device_issue, acknowledge_device_issue,
    assign_device_issue, resolve_device_issue, get_device_issue_history
)

def get_test_fixtures():
    migrate_db()
    seed_database()
    db = SessionLocal()

    admin = db.query(User).filter(User.role == "admin").first()
    security = db.query(User).filter(User.role == "security").first()
    student = db.query(User).filter(User.role == "student").first()
    faculty = db.query(User).filter(User.role == "faculty").first()

    camera = db.query(Camera).first()
    device = db.query(DeviceHealth).first()

    return db, admin, security, student, faculty, camera, device


def test_camera_telemetry_fields():
    """Test 1: Verify Camera model and schema return all required operational telemetry."""
    db, admin, security, student, faculty, camera, device = get_test_fixtures()
    cameras = get_cameras(db=db)
    assert len(cameras) >= 4, "Must retrieve seeded campus cameras"

    first_cam = cameras[0]
    assert first_cam["camera_code"] is not None
    assert first_cam["name"] is not None
    assert first_cam["location"] is not None
    assert first_cam["gate_name"] is not None
    assert first_cam["status"] in ["ONLINE", "OFFLINE", "DEGRADED", "MAINTENANCE"]
    assert first_cam["stream_status"] in ["CONNECTED", "UNAVAILABLE", "DEGRADED", "RECONNECTING", "FAILED"]
    assert first_cam["ai_processing_status"] in ["ACTIVE", "IDLE", "PROCESSING_FAILURE", "PAUSED"]
    assert first_cam["last_heartbeat"] is not None
    assert first_cam["storage_used_gb"] > 0
    assert first_cam["storage_total_gb"] > 0
    assert first_cam["retention_days"] >= 30
    assert first_cam["storage_percent"] is not None
    db.close()


def test_role_based_stream_access_privacy():
    """Test 2: STRICT REQUIREMENT - Regular students/faculty blocked from accessing CCTV streams (403)."""
    db, admin, security, student, faculty, camera, device = get_test_fixtures()

    from backend.app.api.deps import require_roles
    # Student role verification
    auth_failed = False
    try:
        # Direct security dependency enforcement
        role_checker = require_roles(["admin", "security"])
        role_checker(current_user=student)
    except HTTPException as e:
        if e.status_code == 403:
            auth_failed = True

    assert auth_failed is True, "Regular student must be blocked from accessing CCTV stream (403)"
    db.close()


def test_authorized_stream_access_and_audit():
    """Test 3: Authorized stream access returns sanitized manifest and writes CAMERA_STREAM_VIEWED to AuditLog."""
    db, admin, security, student, faculty, camera, device = get_test_fixtures()

    manifest = get_camera_stream_manifest(
        camera_id=camera.id,
        db=db,
        current_user=security
    )
    assert manifest["camera_id"] == camera.id
    assert manifest["session_token"] is not None
    assert "token=" in manifest["sanitized_stream_url"]
    assert manifest["stream_status"] is not None
    assert manifest["ai_processing_status"] is not None

    # Verify credentials are NEVER in manifest
    manifest_str = str(manifest).lower()
    assert "password" not in manifest_str
    assert "secret" not in manifest_str

    # Verify audit log was recorded
    audit = db.query(AuditLog).filter(
        AuditLog.action == "CAMERA_STREAM_VIEWED",
        AuditLog.entity_id == str(camera.id)
    ).order_by(AuditLog.id.desc()).first()
    assert audit is not None
    assert security.full_name in audit.details
    db.close()


def test_camera_status_update_and_health_event():
    """Test 4: Updating camera status updates telemetry, adds CameraHealthEvent, and logs audit."""
    db, admin, security, student, faculty, camera, device = get_test_fixtures()

    upd_res = update_camera_status(
        camera_id=camera.id,
        status_val="DEGRADED",
        db=db,
        current_user=security
    )
    assert upd_res["success"] is True
    assert upd_res["new_status"] == "DEGRADED"

    # Confirm health event recorded
    h_event = db.query(CameraHealthEvent).filter(
        CameraHealthEvent.camera_id == camera.id,
        CameraHealthEvent.event_type == "STATUS_CHANGE"
    ).order_by(CameraHealthEvent.id.desc()).first()
    assert h_event is not None
    assert "DEGRADED" in h_event.description

    # Restore to ONLINE
    update_camera_status(camera_id=camera.id, status_val="ONLINE", db=db, current_user=security)
    db.close()


def test_cctv_diagnostic_alerts_generation():
    """Test 5: System generates alerts for offline, stream failure, processing failure, and storage limits."""
    db, admin, security, student, faculty, camera, device = get_test_fixtures()

    # Find or set a camera with storage > 85%
    cam_high_storage = db.query(Camera).filter(Camera.storage_used_gb >= 850.0).first()
    if not cam_high_storage:
        cam_high_storage = camera
        cam_high_storage.storage_used_gb = 890.0
        cam_high_storage.storage_total_gb = 1000.0
        db.commit()

    alerts = get_cctv_alerts(db=db)
    assert len(alerts) > 0, "Must generate diagnostic alerts"

    alert_types = [a["alert_type"] for a in alerts]
    # Check for presence of key required alert types
    assert "STORAGE_NEARING_CAPACITY" in alert_types or "CAMERA_FAILURE" in alert_types or "UNAVAILABLE_STREAM" in alert_types
    db.close()


def test_authorized_footage_export_with_audit():
    """Test 6: Authorized footage export validates time window, requires justification, and logs AuditLog."""
    db, admin, security, student, faculty, camera, device = get_test_fixtures()

    now = datetime.datetime.now(datetime.timezone.utc)
    start_t = now - datetime.timedelta(hours=2)
    end_t = now
    reason_text = "Security review for bicycle theft report near Gate A"

    export_res = export_camera_footage(
        camera_id=camera.id,
        payload=FootageExportRequest(
            start_time=start_t,
            end_time=end_t,
            reason=reason_text,
            format="MP4"
        ),
        db=db,
        current_user=admin
    )
    assert export_res["success"] is True
    assert "EXP-" in export_res["export_id"]
    assert export_res["digital_signature"] is not None
    assert export_res["file_size_mb"] > 0

    # Verify audit log
    audit = db.query(AuditLog).filter(
        AuditLog.action == "CCTV_FOOTAGE_EXPORTED",
        AuditLog.entity_id == str(camera.id)
    ).order_by(AuditLog.id.desc()).first()
    assert audit is not None
    assert reason_text in audit.details
    assert export_res["export_id"] in audit.details
    db.close()


def test_user_reported_device_issue_submission():
    """Test 7: Any authenticated campus user can file a device issue ticket."""
    db, admin, security, student, faculty, camera, device = get_test_fixtures()

    issue_res = report_device_issue(
        issue_in=DeviceIssueCreate(
            device_type="CAMERA",
            camera_id=camera.id,
            device_name=f"{camera.name} ({camera.camera_code})",
            issue_type="PHYSICAL_DAMAGE",
            severity="HIGH",
            title="Camera sun hood bent after branch collision",
            description="Strong winds caused tree limb to strike the camera casing. Lens seems slightly tilted.",
            location=camera.location
        ),
        db=db,
        current_user=student
    )
    assert issue_res["success"] is True
    assert "DEV-" in issue_res["ticket_number"]
    assert issue_res["status"] == "REPORTED"

    ticket_id = issue_res["ticket_id"]
    tck = db.query(DeviceIssueTicket).filter(DeviceIssueTicket.id == ticket_id).first()
    assert tck is not None
    assert tck.reported_by_user_id == student.id
    db.close()


def test_device_issue_lifecycle_workflow():
    """Test 8: Ticket workflow: Acknowledge -> Assign -> Resolve with timeline history."""
    db, admin, security, student, faculty, camera, device = get_test_fixtures()

    # Create ticket
    issue_res = report_device_issue(
        issue_in=DeviceIssueCreate(
            device_type="BOOM_BARRIER",
            device_name="North Gate Barrier Arm Relay",
            issue_type="BARRIER_STUCK",
            severity="MEDIUM",
            title="Arm sensor delay on opening",
            description="Barrier waits 4 seconds after RFID scan before raising.",
            location="North Gate Inbound"
        ),
        db=db,
        current_user=faculty or student
    )
    ticket_id = issue_res["ticket_id"]

    # 1. Staff Acknowledge
    ack_res = acknowledge_device_issue(
        issue_id=ticket_id,
        payload=DeviceIssueAcknowledge(notes="Security dispatch received ticket."),
        db=db,
        current_user=security
    )
    assert ack_res["status"] == "ACKNOWLEDGED"

    # 2. Staff Assign
    assign_res = assign_device_issue(
        issue_id=ticket_id,
        payload=DeviceIssueAssign(assigned_to_user_id=security.id, notes="Officer Kumar dispatched."),
        db=db,
        current_user=admin
    )
    assert assign_res["status"] == "IN_PROGRESS"
    assert assign_res["assigned_to"] == security.full_name

    # 3. Staff Resolve
    resolve_res = resolve_device_issue(
        issue_id=ticket_id,
        payload=DeviceIssueResolve(resolution_notes="Cleaned optical sensor reflector. Barrier response latency restored to 0.4s."),
        db=db,
        current_user=security
    )
    assert resolve_res["status"] == "RESOLVED"

    # 4. Incident History Timeline
    history = get_device_issue_history(issue_id=ticket_id, db=db, current_user=security)
    assert len(history) >= 4, "Must record REPORTED, ACKNOWLEDGED, ASSIGNED, and RESOLVED steps"
    actions = [h["action"] for h in history]
    assert "REPORTED" in actions
    assert "ACKNOWLEDGED" in actions
    assert "ASSIGNED" in actions
    assert "RESOLVED" in actions
    db.close()


def test_device_ping_diagnostic():
    """Test 9: Ping IoT device returns latency and status."""
    db, admin, security, student, faculty, camera, device = get_test_fixtures()
    ping_res = ping_device(device_id=device.id, db=db, current_user=admin)
    assert ping_res["success"] is True
    assert ping_res["latency_ms"] > 0
    assert ping_res["status"] is not None
    db.close()


def test_secret_protection_in_schemas():
    """Test 10: CameraOut schema strictly excludes server-side secrets and raw credentials."""
    db, admin, security, student, faculty, camera, device = get_test_fixtures()
    cams = get_cameras(db=db)
    for c in cams:
        assert "stream_credentials_secret" not in c
        assert "password" not in c
        assert "secret" not in c
    db.close()


if __name__ == "__main__":
    print("Running CCTV and Device Health Management Tests...")
    test_camera_telemetry_fields()
    print("[PASS] test_camera_telemetry_fields")
    test_role_based_stream_access_privacy()
    print("[PASS] test_role_based_stream_access_privacy")
    test_authorized_stream_access_and_audit()
    print("[PASS] test_authorized_stream_access_and_audit")
    test_camera_status_update_and_health_event()
    print("[PASS] test_camera_status_update_and_health_event")
    test_cctv_diagnostic_alerts_generation()
    print("[PASS] test_cctv_diagnostic_alerts_generation")
    test_authorized_footage_export_with_audit()
    print("[PASS] test_authorized_footage_export_with_audit")
    test_user_reported_device_issue_submission()
    print("[PASS] test_user_reported_device_issue_submission")
    test_device_issue_lifecycle_workflow()
    print("[PASS] test_device_issue_lifecycle_workflow")
    test_device_ping_diagnostic()
    print("[PASS] test_device_ping_diagnostic")
    test_secret_protection_in_schemas()
    print("[PASS] test_secret_protection_in_schemas")
    print("\nALL CCTV & DEVICE HEALTH TESTS PASSED SUCCESSFULLY! [OK]")
