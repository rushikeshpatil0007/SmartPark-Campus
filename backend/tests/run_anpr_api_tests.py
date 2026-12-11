import sys, os
sys.path.insert(0, os.path.abspath("."))
os.environ["TESTING"] = "1"

import time
import threading
import uvicorn
import urllib.request
import urllib.parse
import json

def run_server():
    uvicorn.run("backend.app.main:app", host="127.0.0.1", port=8002, log_level="warning")

def run_api_tests():
    print("=" * 65)
    print("  ANPR LIVE HTTP API TEST SUITE")
    print("=" * 65)

    server_thread = threading.Thread(target=run_server, daemon=True)
    server_thread.start()
    time.sleep(2)

    # 1. Login
    login_data = json.dumps({"email": "admin@campus.edu", "password": "Admin@123"}).encode()
    login_req = urllib.request.Request(
        "http://127.0.0.1:8002/api/auth/login",
        data=login_data,
        headers={"Content-Type": "application/json"}
    )
    login_res = json.loads(urllib.request.urlopen(login_req).read().decode())
    token = login_res["access_token"]
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    print(f"  [PASS] Logged in as: {login_res['user']['email']}")

    # 2. GET /api/ai/config
    cfg_req = urllib.request.Request("http://127.0.0.1:8002/api/ai/config")
    cfg_res = json.loads(urllib.request.urlopen(cfg_req).read().decode())
    assert "confidence_threshold" in cfg_res
    assert "supported_vehicle_types" in cfg_res
    print(f"  [PASS] GET /api/ai/config -> Active threshold: {cfg_res['confidence_threshold']*100:.1f}%")

    # 3. PUT /api/ai/config
    put_data = json.dumps({"confidence_threshold": 0.88}).encode()
    put_req = urllib.request.Request(
        "http://127.0.0.1:8002/api/ai/config",
        data=put_data,
        headers=headers,
        method="PUT"
    )
    put_res = json.loads(urllib.request.urlopen(put_req).read().decode())
    assert put_res["confidence_threshold"] == 0.88
    print(f"  [PASS] PUT /api/ai/config -> Updated threshold to: {put_res['confidence_threshold']*100:.1f}%")

    # 4. POST /api/ai/mock-detect (ENTRY with registered vehicle)
    mock_entry_req = urllib.request.Request(
        "http://127.0.0.1:8002/api/ai/mock-detect?gate_name=North+Gate+A&gate_type=ENTRY&plate_number=KA01MJ7788",
        data=b"",
        headers=headers,
        method="POST"
    )
    mock_entry_res = json.loads(urllib.request.urlopen(mock_entry_req).read().decode())
    assert mock_entry_res["is_simulated"] is True
    assert mock_entry_res["anpr_provider"] == "mock_anpr"
    assert mock_entry_res["matched_registered_user"] is not None
    print(f"  [PASS] POST /api/ai/mock-detect ENTRY -> Matched User: {mock_entry_res['matched_registered_user']['name']}")

    # 5. POST /api/ai/mock-detect (EXIT with low confidence - unverified exit clearance block)
    mock_exit_req = urllib.request.Request(
        "http://127.0.0.1:8002/api/ai/mock-detect?gate_name=North+Exit+Gate&gate_type=EXIT&force_low_confidence=true",
        data=b"",
        headers=headers,
        method="POST"
    )
    mock_exit_res = json.loads(urllib.request.urlopen(mock_exit_req).read().decode())
    assert mock_exit_res["can_release"] is False
    assert mock_exit_res["barrier_action"] == "LOCKED_PENDING_VERIFICATION"
    event_id = mock_exit_res["event_id"]
    print(f"  [PASS] POST /api/ai/mock-detect EXIT (Low Conf) -> Barrier: {mock_exit_res['barrier_action']} (can_release: {mock_exit_res['can_release']})")

    # 6. POST /api/ai/events/{id}/verify (Manual verification)
    verify_req = urllib.request.Request(
        f"http://127.0.0.1:8002/api/ai/events/{event_id}/verify",
        data=b"",
        headers=headers,
        method="POST"
    )
    verify_res = json.loads(urllib.request.urlopen(verify_req).read().decode())
    assert verify_res["review_status"] == "VERIFIED"
    print(f"  [PASS] POST /api/ai/events/{event_id}/verify -> Status: {verify_res['review_status']}")

    # 7. POST /api/ai/events/{id}/correct (Manual correction preserving raw OCR)
    corr_data = json.dumps({
        "corrected_plate": "KA01MJ8899",
        "reason": "Security guard verified registration badge"
    }).encode()
    corr_req = urllib.request.Request(
        f"http://127.0.0.1:8002/api/ai/events/{event_id}/correct",
        data=corr_data,
        headers=headers,
        method="POST"
    )
    corr_res = json.loads(urllib.request.urlopen(corr_req).read().decode())
    assert corr_res["corrected_plate"] == "KA01MJ8899"
    assert corr_res["raw_ocr"] is not None
    print(f"  [PASS] POST /api/ai/events/{event_id}/correct -> Corrected: {corr_res['corrected_plate']} (Raw preserved: {corr_res['raw_ocr']})")

    # 8. GET /api/ai/events (Filter list)
    events_req = urllib.request.Request(
        "http://127.0.0.1:8002/api/ai/events?gate_type=EXIT&page=1&limit=5",
        headers=headers
    )
    events_res = json.loads(urllib.request.urlopen(events_req).read().decode())
    assert events_res["total"] > 0
    assert len(events_res["items"]) > 0
    first_item = events_res["items"][0]
    assert "gate_type" in first_item
    assert "cropped_plate_url" in first_item
    print(f"  [PASS] GET /api/ai/events -> Found {events_res['total']} exit events (Latest: {first_item['detected_plate']})")

    # Reset threshold back to 0.85
    reset_data = json.dumps({"confidence_threshold": 0.85}).encode()
    urllib.request.urlopen(urllib.request.Request(
        "http://127.0.0.1:8002/api/ai/config",
        data=reset_data,
        headers=headers,
        method="PUT"
    ))

    print("\n" + "=" * 65)
    print("  ALL 8 LIVE ANPR HTTP ENDPOINTS TESTED AND VERIFIED! [OK]")
    print("=" * 65)

if __name__ == "__main__":
    run_api_tests()
