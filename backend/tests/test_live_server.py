import sys, os
sys.path.insert(0, os.path.abspath("."))
import time
import threading
import uvicorn
import urllib.request
import json

def run_server():
    uvicorn.run("backend.app.main:app", host="127.0.0.1", port=8001, log_level="warning")

if __name__ == "__main__":
    t = threading.Thread(target=run_server, daemon=True)
    t.start()
    time.sleep(2)

    # 1. Health check
    req = urllib.request.urlopen("http://127.0.0.1:8001/health")
    data = json.loads(req.read().decode())
    print("HEALTH OK:", data["status"])

    # 2. Login
    login_data = json.dumps({"email": "admin@campus.edu", "password": "Admin@123"}).encode()
    login_req = urllib.request.Request(
        "http://127.0.0.1:8001/api/auth/login",
        data=login_data,
        headers={"Content-Type": "application/json"}
    )
    login_res = json.loads(urllib.request.urlopen(login_req).read().decode())
    token = login_res["access_token"]
    print("LOGIN OK: Role is", login_res["role"])

    # 3. Dashboard summary & filter tests
    dash_req = urllib.request.Request(
        "http://127.0.0.1:8001/api/dashboard/summary",
        headers={"Authorization": f"Bearer {token}"}
    )
    dash_res = json.loads(urllib.request.urlopen(dash_req).read().decode())
    assert "spaces" in dash_res
    assert "cars" in dash_res["spaces"]
    assert "bikes" in dash_res["spaces"]
    assert "vehicles_inside_campus" in dash_res
    assert "gate_congestion" in dash_res
    assert "peak_hours" in dash_res
    assert "recent_detections" in dash_res
    print("DASHBOARD DEFAULT OK: Total capacity is", dash_res["spaces"]["total"]["capacity"],
          "| Cars:", dash_res["spaces"]["cars"]["capacity"],
          "| Bikes:", dash_res["spaces"]["bikes"]["capacity"])

    # 3b. Test Vehicle Type Filter (Bikes)
    bike_req = urllib.request.Request(
        "http://127.0.0.1:8001/api/dashboard/summary?vehicle_type=MOTORCYCLE",
        headers={"Authorization": f"Bearer {token}"}
    )
    bike_res = json.loads(urllib.request.urlopen(bike_req).read().decode())
    assert bike_res["filters_applied"]["vehicle_type"] == "MOTORCYCLE"
    print("DASHBOARD BIKE FILTER OK: Capacity is", bike_res["spaces"]["total"]["capacity"])

    # 3c. Test Date Range Filter (7 Days)
    week_req = urllib.request.Request(
        "http://127.0.0.1:8001/api/dashboard/summary?date_range=7days",
        headers={"Authorization": f"Bearer {token}"}
    )
    week_res = json.loads(urllib.request.urlopen(week_req).read().decode())
    assert len(week_res["hourly_trend"]) == 7
    print("DASHBOARD 7-DAYS TREND OK: Data points count is", len(week_res["hourly_trend"]))

    # 4. Duplicate plate check
    dup_req = urllib.request.Request(
        "http://127.0.0.1:8001/api/sessions/check-duplicate/KA01MJ7788",
        headers={"Authorization": f"Bearer {token}"}
    )
    dup_res = json.loads(urllib.request.urlopen(dup_req).read().decode())
    print("DUPLICATE CHECK OK: Has duplicate is", dup_res["has_duplicate"])

    # 5. Smart Exit Validation
    exit_val_data = json.dumps({"plate_number": "KA01MJ7788"}).encode()
    exit_val_req = urllib.request.Request(
        "http://127.0.0.1:8001/api/smart-exit/validate",
        data=exit_val_data,
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"}
    )
    exit_val_res = json.loads(urllib.request.urlopen(exit_val_req).read().decode())
    print("SMART EXIT OK: Found is", exit_val_res["found"], "Fee:", exit_val_res["calculated_fee"])

    # 6. Congestion Analytics
    cong_req = urllib.request.Request(
        "http://127.0.0.1:8001/api/congestion/analytics",
        headers={"Authorization": f"Bearer {token}"}
    )
    cong_res = json.loads(urllib.request.urlopen(cong_req).read().decode())
    print("CONGESTION OK: Gates tracked:", len(cong_res["gates"]), "Status:", cong_res["congestion_status"])

    # 7. CCTV Cameras
    cctv_req = urllib.request.Request(
        "http://127.0.0.1:8001/api/cctv/cameras",
        headers={"Authorization": f"Bearer {token}"}
    )
    cctv_res = json.loads(urllib.request.urlopen(cctv_req).read().decode())
    print("CCTV OK: Total cameras:", len(cctv_res))

    # 8. Report Export (CSV)
    rep_req = urllib.request.Request(
        "http://127.0.0.1:8001/api/reports/export?report_type=sessions&format=csv",
        headers={"Authorization": f"Bearer {token}"}
    )
    rep_res = urllib.request.urlopen(rep_req)
    csv_bytes = rep_res.read()
    print("REPORT CSV OK: Received", len(csv_bytes), "bytes")

    # 9. Frontend Root SPA check
    spa_req = urllib.request.urlopen("http://127.0.0.1:8001/")
    spa_html = spa_req.read().decode()
    assert "CampusPark AI" in spa_html
    print("FRONTEND SPA SERVED OK: index.html length is", len(spa_html))

    print("ALL LIVE SERVER INTEGRATION TESTS PASSED PERFECTLY!")
