import sys, os
import uuid
import datetime
import time
import threading
import json
import urllib.request
import urllib.parse
import urllib.error

sys.path.insert(0, os.path.abspath("."))
os.environ["TESTING"] = "1"

import uvicorn
from backend.app.database import SessionLocal
from backend.app.models.models import User, Camera, DeviceHealth
from backend.app.migrate import migrate_db
from backend.app.services.seed_data import seed_database

PORT = 8005
BASE_URL = f"http://127.0.0.1:{PORT}"

def run_server():
    uvicorn.run("backend.app.main:app", host="127.0.0.1", port=PORT, log_level="warning")

def http_get(url: str, token: str = None):
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    resp = urllib.request.urlopen(req)
    return json.loads(resp.read().decode())

def http_post(url: str, data: dict, token: str = None):
    body = json.dumps(data).encode("utf-8")
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=body, headers=headers, method="POST")
    resp = urllib.request.urlopen(req)
    return json.loads(resp.read().decode())

def http_put(url: str, data: dict, token: str = None):
    body = json.dumps(data).encode("utf-8")
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=body, headers=headers, method="PUT")
    resp = urllib.request.urlopen(req)
    return json.loads(resp.read().decode())

def run_api_tests():
    print("=" * 65, flush=True)
    print("  CCTV & DEVICE HEALTH MANAGEMENT LIVE HTTP API TEST SUITE", flush=True)
    print("=" * 65, flush=True)

    migrate_db()
    seed_database()

    server_thread = threading.Thread(target=run_server, daemon=True)
    server_thread.start()
    time.sleep(2.5)

    # 1. Login roles
    admin_login = http_post(f"{BASE_URL}/api/auth/login", {"email": "admin@campus.edu", "password": "Admin@123"})
    admin_token = admin_login["access_token"]

    sec_login = http_post(f"{BASE_URL}/api/auth/login", {"email": "security@campus.edu", "password": "Security@123"})
    sec_token = sec_login["access_token"]

    student_login = http_post(f"{BASE_URL}/api/auth/login", {"email": "alex.student@campus.edu", "password": "Student@123"})
    student_token = student_login["access_token"]

    print("  [PASS] Successfully authenticated Admin, Security, and Student roles.", flush=True)

    # 2. GET /api/cctv/cameras
    print("\n[API TEST 1] GET /api/cctv/cameras (Telemetry & Storage)", flush=True)
    cams = http_get(f"{BASE_URL}/api/cctv/cameras", token=admin_token)
    assert len(cams) >= 4
    first_cam = cams[0]
    cam_id = first_cam["id"]
    assert "storage_percent" in first_cam
    assert "gate_name" in first_cam
    assert "stream_status" in first_cam
    print(f"  [PASS] Retrieved {len(cams)} cameras with gate names and storage quotas.", flush=True)

    # 3. GET /api/cctv/alerts
    print("\n[API TEST 2] GET /api/cctv/alerts (Watchdog Alarms)", flush=True)
    alerts = http_get(f"{BASE_URL}/api/cctv/alerts", token=sec_token)
    assert len(alerts) > 0
    print(f"  [PASS] Watchdog detected {len(alerts)} alerts (Storage, offline, stream).", flush=True)

    # 4. GET /api/cctv/cameras/{id}/stream (Role-Based Access Control)
    print("\n[API TEST 3] GET /api/cctv/cameras/{id}/stream (Security Privacy Interlock)", flush=True)
    student_blocked = False
    try:
        http_get(f"{BASE_URL}/api/cctv/cameras/{cam_id}/stream", token=student_token)
    except urllib.error.HTTPError as e:
        if e.code == 403:
            student_blocked = True

    assert student_blocked is True, "Student must be blocked from viewing raw camera stream (403)"
    print("  [PASS] Privacy rule verified: Unauthorized stream access rejected with 403 Forbidden.", flush=True)

    # Authorized Security Stream Access
    sec_stream = http_get(f"{BASE_URL}/api/cctv/cameras/{cam_id}/stream", token=sec_token)
    assert "token=" in sec_stream["sanitized_stream_url"]
    assert "password" not in str(sec_stream).lower()
    print(f"  [PASS] Authorized stream manifest issued for {sec_stream['camera_code']}. Zero credentials leaked.", flush=True)

    # 5. POST /api/cctv/cameras/{id}/export-footage
    print("\n[API TEST 4] POST /api/cctv/cameras/{id}/export-footage (Audit Chain)", flush=True)
    now = datetime.datetime.now(datetime.timezone.utc)
    export_payload = {
        "start_time": (now - datetime.timedelta(hours=1)).isoformat(),
        "end_time": now.isoformat(),
        "reason": "Investigation of alleged vehicle hit-and-run at North Barrier",
        "format": "MP4"
    }

    # Student cannot export
    student_exp_blocked = False
    try:
        http_post(f"{BASE_URL}/api/cctv/cameras/{cam_id}/export-footage", export_payload, token=student_token)
    except urllib.error.HTTPError as e:
        if e.code == 403:
            student_exp_blocked = True
    assert student_exp_blocked is True

    # Security can export
    exp_res = http_post(f"{BASE_URL}/api/cctv/cameras/{cam_id}/export-footage", export_payload, token=sec_token)
    assert exp_res["success"] is True
    assert "digital_signature" in exp_res
    print(f"  [PASS] Footage export #{exp_res['export_id']} watermarked & audited ({exp_res['digital_signature']}).", flush=True)

    # 6. GET /api/cctv/cameras/{id}/recent-activity
    print("\n[API TEST 5] GET /api/cctv/cameras/{id}/recent-activity", flush=True)
    act_res = http_get(f"{BASE_URL}/api/cctv/cameras/{cam_id}/recent-activity", token=sec_token)
    assert "recent_detections" in act_res
    assert "health_events" in act_res
    print(f"  [PASS] Retrieved recent detections & health events for Camera #{cam_id}.", flush=True)

    # 7. POST /api/devices/issues (User Report Issue Form)
    print("\n[API TEST 6] POST /api/devices/issues (Student Files Ticket)", flush=True)
    issue_payload = {
        "device_type": "CAMERA",
        "camera_id": cam_id,
        "device_name": f"North Gate Camera (CAM-NG-01)",
        "issue_type": "PHYSICAL_DAMAGE",
        "severity": "MEDIUM",
        "title": "Camera sun shield loose after storm",
        "description": "Protective sun visor is hanging loose on the housing bracket.",
        "location": "North Gate A"
    }
    issue_res = http_post(f"{BASE_URL}/api/devices/issues", issue_payload, token=student_token)
    assert issue_res["success"] is True
    ticket_id = issue_res["ticket_id"]
    ticket_num = issue_res["ticket_number"]
    print(f"  [PASS] Device issue ticket #{ticket_num} filed successfully.", flush=True)

    # 8. POST /api/devices/issues/{id}/acknowledge
    print("\n[API TEST 7] POST /api/devices/issues/{id}/acknowledge", flush=True)
    ack_res = http_post(
        f"{BASE_URL}/api/devices/issues/{ticket_id}/acknowledge",
        {"notes": "Security dispatcher assigned inspection."},
        token=sec_token
    )
    assert ack_res["status"] == "ACKNOWLEDGED"
    print(f"  [PASS] Ticket #{ticket_num} transitioned to ACKNOWLEDGED.", flush=True)

    # 9. POST /api/devices/issues/{id}/assign
    print("\n[API TEST 8] POST /api/devices/issues/{id}/assign", flush=True)
    assign_res = http_post(
        f"{BASE_URL}/api/devices/issues/{ticket_id}/assign",
        {"assigned_to_user_id": sec_login["user"]["id"], "notes": "Dispatched field unit"},
        token=admin_token
    )
    assert assign_res["status"] == "IN_PROGRESS"
    print(f"  [PASS] Ticket #{ticket_num} assigned to {assign_res['assigned_to']}.", flush=True)

    # 10. POST /api/devices/issues/{id}/resolve
    print("\n[API TEST 9] POST /api/devices/issues/{id}/resolve", flush=True)
    res_res = http_post(
        f"{BASE_URL}/api/devices/issues/{ticket_id}/resolve",
        {"resolution_notes": "Tightened housing mount bracket screws with locking washers."},
        token=sec_token
    )
    assert res_res["status"] == "RESOLVED"
    print(f"  [PASS] Ticket #{ticket_num} marked RESOLVED with documented notes.", flush=True)

    # 11. GET /api/devices/issues/{id}/history
    print("\n[API TEST 10] GET /api/devices/issues/{id}/history", flush=True)
    hist_res = http_get(f"{BASE_URL}/api/devices/issues/{ticket_id}/history", token=sec_token)
    assert len(hist_res) >= 4
    actions = [h["action"] for h in hist_res]
    print(f"  [PASS] Full incident history timeline verified: {' -> '.join(actions)}", flush=True)

    print("\n" + "=" * 65, flush=True)
    print("  ALL 10 CCTV & DEVICE HEALTH LIVE API TESTS PASSED! [OK]", flush=True)
    print("=" * 65, flush=True)

if __name__ == "__main__":
    run_api_tests()
    sys.exit(0)
