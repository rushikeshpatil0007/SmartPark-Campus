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
    uvicorn.run("backend.app.main:app", host="127.0.0.1", port=8003, log_level="warning")

def run_api_tests():
    print("=" * 65)
    print("  AI TRAFFIC & SMART EXIT LIVE HTTP API TEST SUITE")
    print("=" * 65)

    server_thread = threading.Thread(target=run_server, daemon=True)
    server_thread.start()
    time.sleep(2)

    # 1. Login
    login_data = json.dumps({"email": "admin@campus.edu", "password": "Admin@123"}).encode()
    login_req = urllib.request.Request(
        "http://127.0.0.1:8003/api/auth/login",
        data=login_data,
        headers={"Content-Type": "application/json"}
    )
    login_res = json.loads(urllib.request.urlopen(login_req).read().decode())
    token = login_res["access_token"]
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    print(f"  [PASS] Logged in as: {login_res['user']['email']}")

    # 2. GET /api/congestion/analytics
    c_req = urllib.request.Request("http://127.0.0.1:8003/api/congestion/analytics", headers=headers)
    c_res = json.loads(urllib.request.urlopen(c_req).read().decode())
    assert "gate_queues" in c_res
    assert "zone_occupancies" in c_res
    assert "demand_forecast" in c_res
    assert len(c_res["gate_queues"]) >= 4
    print(f"  [PASS] GET /api/congestion/analytics -> Tracked {len(c_res['gate_queues'])} gate queues & {len(c_res['zone_occupancies'])} zones.")

    # 3. GET /api/congestion/forecast
    f_req = urllib.request.Request("http://127.0.0.1:8003/api/congestion/forecast", headers=headers)
    f_res = json.loads(urllib.request.urlopen(f_req).read().decode())
    assert len(f_res["forecast_horizons"]) == 4
    print(f"  [PASS] GET /api/congestion/forecast -> 4-hour forecast verified.")

    # 4. PUT /api/congestion/thresholds/{zone_id}
    zone_id = c_res["zone_occupancies"][0]["zone_id"]
    t_put_req = urllib.request.Request(
        f"http://127.0.0.1:8003/api/congestion/thresholds/{zone_id}?warning_pct=70&critical_pct=88",
        headers=headers,
        method="PUT"
    )
    t_put_res = json.loads(urllib.request.urlopen(t_put_req).read().decode())
    assert t_put_res["warning_threshold_pct"] == 70.0
    print(f"  [PASS] PUT /api/congestion/thresholds/{zone_id} -> Thresholds updated: 70% / 88%.")

    # 5. GET /api/smart-exit/routes
    r_req = urllib.request.Request("http://127.0.0.1:8003/api/smart-exit/routes", headers=headers)
    r_res = json.loads(urllib.request.urlopen(r_req).read().decode())
    assert len(r_res) >= 4
    print(f"  [PASS] GET /api/smart-exit/routes -> Retrieved {len(r_res)} route conditions.")

    # 6. GET /api/smart-exit/timetable
    tt_req = urllib.request.Request("http://127.0.0.1:8003/api/smart-exit/timetable", headers=headers)
    tt_res = json.loads(urllib.request.urlopen(tt_req).read().decode())
    assert len(tt_res) >= 3
    print(f"  [PASS] GET /api/smart-exit/timetable -> Retrieved {len(tt_res)} college dismissal schedules.")

    # 7. POST /api/smart-exit/plans/initiate
    init_data = json.dumps({
        "timetable_event": "School of Engineering Dismissal",
        "notes": "Live HTTP API Test"
    }).encode()
    init_req = urllib.request.Request(
        "http://127.0.0.1:8003/api/smart-exit/plans/initiate",
        data=init_data,
        headers=headers,
        method="POST"
    )
    init_res = json.loads(urllib.request.urlopen(init_req).read().decode())
    assert init_res["success"] is True
    plan_id = init_res["plan_id"]
    print(f"  [PASS] POST /api/smart-exit/plans/initiate -> Plan #{plan_id} ({init_res['plan_code']}) initiated.")

    # 8. GET /api/smart-exit/plans/latest
    latest_req = urllib.request.Request("http://127.0.0.1:8003/api/smart-exit/plans/latest", headers=headers)
    latest_res = json.loads(urllib.request.urlopen(latest_req).read().decode())
    assert "phases" in latest_res
    assert len(latest_res["phases"]) >= 2
    print(f"  [PASS] GET /api/smart-exit/plans/latest -> {len(latest_res['phases'])} phases generated with safety score: {latest_res['safety_status']}.")

    # 9. POST /api/smart-exit/plans/{id}/approve
    appr_req = urllib.request.Request(
        f"http://127.0.0.1:8003/api/smart-exit/plans/{plan_id}/approve",
        data=b"",
        headers=headers,
        method="POST"
    )
    appr_res = json.loads(urllib.request.urlopen(appr_req).read().decode())
    assert appr_res["status"] == "APPROVED"
    print(f"  [PASS] POST /api/smart-exit/plans/{plan_id}/approve -> Plan approved.")

    # 10. POST /api/smart-exit/plans/{id}/override
    over_data = json.dumps({
        "modified_phases": latest_res["phases"],
        "override_reason": "Testing manual override API logging"
    }).encode()
    over_req = urllib.request.Request(
        f"http://127.0.0.1:8003/api/smart-exit/plans/{plan_id}/override",
        data=over_data,
        headers=headers,
        method="POST"
    )
    over_res = json.loads(urllib.request.urlopen(over_req).read().decode())
    assert over_res["status"] == "OVERRIDDEN"
    print(f"  [PASS] POST /api/smart-exit/plans/{plan_id}/override -> Override logged with audit justification.")

    # 11. GET /api/smart-exit/plans/{id}/clearing-status
    status_req = urllib.request.Request(f"http://127.0.0.1:8003/api/smart-exit/plans/{plan_id}/clearing-status", headers=headers)
    status_res = json.loads(urllib.request.urlopen(status_req).read().decode())
    assert "vehicles_remaining" in status_res
    print(f"  [PASS] GET /api/smart-exit/plans/{plan_id}/clearing-status -> Remaining vehicles: {status_res['vehicles_remaining']}.")

    # 12. GET /api/smart-exit/plans/{id}/report
    rep_req = urllib.request.Request(f"http://127.0.0.1:8003/api/smart-exit/plans/{plan_id}/report", headers=headers)
    rep_res = json.loads(urllib.request.urlopen(rep_req).read().decode())
    assert "report_title" in rep_res
    assert "overstay_vehicles_sweep_list" in rep_res
    assert "audit_trail" in rep_res
    assert rep_res["override_occurred"] is True
    print(f"  [PASS] GET /api/smart-exit/plans/{plan_id}/report -> Full End-of-Day report generated successfully.")

    print("\n" + "=" * 65)
    print("  ALL 12 LIVE HTTP API ENDPOINTS TESTED AND VERIFIED! [OK]")
    print("=" * 65)

if __name__ == "__main__":
    run_api_tests()
