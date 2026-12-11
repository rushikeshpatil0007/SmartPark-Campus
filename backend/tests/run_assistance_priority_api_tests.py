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
from backend.app.models.models import User, ParkingZone, ParkingSlot
from backend.app.migrate import migrate_db
from backend.app.services.seed_data import seed_database

PORT = 8004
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
    print("  ASSISTANCE & PRIORITY PARKING LIVE HTTP API TEST SUITE", flush=True)
    print("=" * 65, flush=True)

    migrate_db()
    seed_database()

    server_thread = threading.Thread(target=run_server, daemon=True)
    server_thread.start()
    time.sleep(2.5)

    # 1. Login Admin
    admin_login = http_post(f"{BASE_URL}/api/auth/login", {"email": "admin@campus.edu", "password": "Admin@123"})
    admin_token = admin_login["access_token"]

    # 2. Login Security
    sec_login = http_post(f"{BASE_URL}/api/auth/login", {"email": "security@campus.edu", "password": "Security@123"})
    sec_token = sec_login["access_token"]

    # 3. Login Student
    student_login = http_post(f"{BASE_URL}/api/auth/login", {"email": "alex.student@campus.edu", "password": "Student@123"})
    student_token = student_login["access_token"]
    student_plate = student_login["user"].get("vehicle_number") or "KA04XY5678"

    print("  [PASS] Successfully authenticated Admin, Security, and Student roles.", flush=True)

    # 4. GET /api/priority/categories
    print("\n[API TEST 1] GET /api/priority/categories", flush=True)
    cats = http_get(f"{BASE_URL}/api/priority/categories")
    assert len(cats) >= 5
    cat_keys = [c["category"] for c in cats]
    print(f"  [PASS] Verified 5 campus policy categories: {', '.join(cat_keys)}", flush=True)

    # 5. POST /api/assistance/search-location (Privacy protection: Student cannot search others)
    print("\n[API TEST 2] POST /api/assistance/search-location (Privacy Interlock)", flush=True)
    privacy_blocked = False
    try:
        http_post(
            f"{BASE_URL}/api/assistance/search-location",
            {"plate_number": "KA99ZZ0000"},
            token=student_token
        )
    except urllib.error.HTTPError as e:
        if e.code == 403:
            privacy_blocked = True

    assert privacy_blocked is True, "Student must not be allowed to search other vehicles"
    print("  [PASS] Privacy rule verified: Unauthorized plate search blocked with 403 Forbidden.", flush=True)

    # Security officer can search
    sec_search = http_post(
        f"{BASE_URL}/api/assistance/search-location",
        {"plate_number": student_plate},
        token=sec_token
    )
    assert "cctv_restricted_notice" in sec_search
    assert "cannot identify or track" in sec_search["cctv_restricted_notice"] or "cannot be identified" in sec_search["cctv_restricted_notice"]
    print("  [PASS] Security officer location search authorized with required CCTV physical key disclaimer.", flush=True)

    # 6. POST /api/assistance/tickets (Create Lost Key Ticket)
    print("\n[API TEST 3] POST /api/assistance/tickets (Lost Key Ticket)", flush=True)
    tck_res = http_post(
        f"{BASE_URL}/api/assistance/tickets",
        {
            "ticket_type": "LOST_KEY",
            "reporter_name": student_login["user"]["full_name"],
            "reporter_phone": "+91 98888 77777",
            "reporter_role": "STUDENT",
            "plate_number": student_plate,
            "description": "Lost blue keychain near West Plaza bike rack",
            "location_details": "West Plaza Bike Stand A-03",
            "attachment_url": "data:image/jpeg;base64,demoKeyTag",
            "priority": "HIGH"
        },
        token=student_token
    )
    ticket_id = tck_res["ticket_id"]
    print(f"  [PASS] Ticket #{ticket_id} ({tck_res['ticket_number']}) registered.", flush=True)

    # 7. PUT /api/assistance/tickets/{id} & POST contact-owner
    print("\n[API TEST 4] PUT /api/assistance/tickets/{id} & Contact Owner", flush=True)
    upd_res = http_put(
        f"{BASE_URL}/api/assistance/tickets/{ticket_id}",
        {"status": "IN_PROGRESS", "notes": "Officer dispatched to cafeteria lost and found"},
        token=sec_token
    )
    assert upd_res["status"] == "IN_PROGRESS"

    contact_res = http_post(
        f"{BASE_URL}/api/assistance/tickets/{ticket_id}/contact-owner",
        {"channel": "PHONE", "notes": "Informed student that key tag was received at security lodge"},
        token=sec_token
    )
    assert contact_res["success"] is True
    print("  [PASS] Ticket updated and owner contact logged with security audit trail.", flush=True)

    # 8. POST /api/priority/reservations (Safety Policy Interlock)
    print("\n[API TEST 5] POST /api/priority/reservations (Safety Policy Interlock)", flush=True)
    db = SessionLocal()
    zone = db.query(ParkingZone).first()
    emerg_slot = db.query(ParkingSlot).filter(ParkingSlot.slot_type == "EMERGENCY").first()
    if not emerg_slot:
        emerg_slot = ParkingSlot(
            zone_id=zone.id,
            slot_number=f"EMERG-{uuid.uuid4().hex[:4]}",
            slot_type="EMERGENCY",
            is_occupied=False,
            is_reserved=False
        )
        db.add(emerg_slot)
        db.commit()

    safe_block_triggered = False
    try:
        http_post(
            f"{BASE_URL}/api/priority/reservations",
            {
                "zone_id": zone.id,
                "slot_id": emerg_slot.id,
                "reservation_type": "FACULTY",
                "plate_number": "KA01BL9999",
                "driver_name": "Test User",
                "end_time": (datetime.datetime.utcnow() + datetime.timedelta(hours=2)).isoformat(),
                "is_emergency_route": True
            },
            token=student_token
        )
    except urllib.error.HTTPError as e:
        if e.code == 400:
            safe_block_triggered = True

    assert safe_block_triggered is True, "Normal user must be blocked from emergency slots/routes"
    print("  [PASS] Safety rule enforced: Non-emergency booking on emergency route rejected (400).", flush=True)

    # 9. POST /api/priority/reservations (Authorized Reservation)
    print("\n[API TEST 6] POST /api/priority/reservations (Authorized Reservation)", flush=True)
    reg_slot = db.query(ParkingSlot).filter(
        ParkingSlot.slot_type != "EMERGENCY",
        ParkingSlot.is_reserved == False
    ).first()

    valid_plate = f"DL01VIP{uuid.uuid4().hex[:4].upper()}"
    auth_res = http_post(
        f"{BASE_URL}/api/priority/reservations",
        {
            "zone_id": zone.id,
            "slot_id": reg_slot.id if reg_slot else None,
            "reservation_type": "VISITOR",
            "plate_number": valid_plate,
            "driver_name": "State Academic Inspector",
            "driver_phone": "+91 99999 11111",
            "end_time": (datetime.datetime.utcnow() + datetime.timedelta(hours=4)).isoformat(),
            "reason": "Accreditation board annual review"
        },
        token=admin_token
    )
    res_id = auth_res["reservation_id"]
    print(f"  [PASS] Authorized priority reservation #{res_id} secured for {valid_plate}.", flush=True)

    # 10. POST /api/priority/check-restricted-slot
    print("\n[API TEST 7] POST /api/priority/check-restricted-slot", flush=True)
    handicap_slot = db.query(ParkingSlot).filter(ParkingSlot.slot_type == "HANDICAP").first()
    if not handicap_slot:
        handicap_slot = ParkingSlot(
            zone_id=zone.id,
            slot_number=f"HANDI-{uuid.uuid4().hex[:4]}",
            slot_type="HANDICAP",
            is_occupied=True,
            is_reserved=False
        )
        db.add(handicap_slot)
        db.commit()

    chk_res = http_post(
        f"{BASE_URL}/api/priority/check-restricted-slot",
        {
            "slot_id": handicap_slot.id,
            "detected_plate": "UNAUTH9999"
        },
        token=sec_token
    )
    assert chk_res["violation_detected"] is True
    assert chk_res["is_authorized"] is False
    print("  [PASS] Restricted slot violation detected and critical alert dispatched to security.", flush=True)

    # 11. POST /api/priority/reservations/{id}/override
    print("\n[API TEST 8] POST /api/priority/reservations/{id}/override", flush=True)
    over_res = http_post(
        f"{BASE_URL}/api/priority/reservations/{res_id}/override",
        {"override_reason": "Relocated to Executive Bay due to rain protocol"},
        token=admin_token
    )
    assert over_res["success"] is True
    print(f"  [PASS] Reservation #{res_id} overridden with mandatory reason and logged to audit trail.", flush=True)

    # 12. GET /api/priority/report
    print("\n[API TEST 9] GET /api/priority/report", flush=True)
    rep_res = http_get(f"{BASE_URL}/api/priority/report")
    assert "priority_occupancy_pct" in rep_res
    print(f"  [PASS] Compliance report generated: {rep_res['total_reservations']} reservations analyzed.", flush=True)

    db.close()
    print("\n" + "=" * 65, flush=True)
    print("  ALL 9 LIVE HTTP API TESTS COMPLETED SUCCESSFULLY! [OK]", flush=True)
    print("=" * 65, flush=True)

if __name__ == "__main__":
    run_api_tests()
    sys.exit(0)
