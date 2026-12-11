import sys, os
import uuid
import datetime
from fastapi import HTTPException

sys.path.insert(0, os.path.abspath("."))
os.environ["TESTING"] = "1"

from backend.app.database import SessionLocal, Base, engine
from backend.app.models.models import (
    User, ParkingZone, ParkingSlot, VehicleSession,
    AssistanceTicket, PriorityReservation, OvercrowdingAlert, AuditLog
)
from backend.app.migrate import migrate_db
from backend.app.services.seed_data import seed_database
from backend.app.schemas.schemas import (
    VehicleLocationSearchRequest,
    AssistanceTicketCreate,
    AssistanceTicketUpdate,
    ContactOwnerRequest,
    PriorityReservationCreate,
    PriorityReservationOverrideRequest,
    RestrictedSlotCheckRequest,
)
from backend.app.api.routers.assistance import (
    search_vehicle_location,
    create_assistance_ticket,
    update_assistance_ticket,
    contact_verified_owner,
)
from backend.app.api.routers.priority import (
    get_priority_categories,
    create_priority_reservation,
    get_priority_reservations,
    check_restricted_slot_violation,
    override_priority_reservation,
    get_priority_parking_report,
)

def get_test_fixtures():
    migrate_db()
    seed_database()
    db = SessionLocal()

    admin = db.query(User).filter(User.role == "admin").first()
    security = db.query(User).filter(User.role == "security").first()
    student = db.query(User).filter(User.role == "student").first()
    faculty = db.query(User).filter(User.role == "faculty").first()

    zone = db.query(ParkingZone).first()
    slot = db.query(ParkingSlot).filter(ParkingSlot.zone_id == zone.id).first()

    return db, admin, security, student, faculty, zone, slot

def test_authorized_vehicle_location_search():
    db, admin, security, student, faculty, zone, slot = get_test_fixtures()
    student_plate = student.vehicle_number or "KA01ST9999"
    student.vehicle_number = student_plate

    uid = uuid.uuid4().hex[:6]
    session = VehicleSession(
        session_code=f"SESS-LOC-{uid}",
        plate_number=student_plate,
        vehicle_type="CAR",
        entry_gate="North Gate A",
        zone_id=zone.id,
        slot_id=slot.id if slot else None,
        status="ACTIVE"
    )
    db.add(session)
    db.commit()

    res = search_vehicle_location(
        req=VehicleLocationSearchRequest(plate_number=student_plate),
        db=db,
        current_user=student
    )
    assert res.found is True
    assert res.last_verified_zone == zone.name
    assert "CCTV footage" in res.cctv_restricted_notice
    assert "cannot identify or track" in res.cctv_restricted_notice or "cannot be identified" in res.cctv_restricted_notice
    db.close()

def test_privacy_enforcement_and_audit():
    db, admin, security, student, faculty, zone, slot = get_test_fixtures()
    other_plate = "DL03XY1199"

    blocked = False
    try:
        search_vehicle_location(
            req=VehicleLocationSearchRequest(plate_number=other_plate),
            db=db,
            current_user=student
        )
    except HTTPException as e:
        if e.status_code == 403:
            blocked = True

    assert blocked is True, "Unauthorized user must be blocked from searching other people's vehicle locations (403)"

    sec_res = search_vehicle_location(
        req=VehicleLocationSearchRequest(plate_number=other_plate),
        db=db,
        current_user=security
    )
    assert sec_res is not None

    search_audit = db.query(AuditLog).filter(
        AuditLog.action == "VEHICLE_LOCATION_LOOKUP"
    ).order_by(AuditLog.id.desc()).first()
    assert search_audit is not None
    db.close()

def test_assistance_ticket_lifecycle_and_owner_contact():
    db, admin, security, student, faculty, zone, slot = get_test_fixtures()
    student_plate = student.vehicle_number or "KA01ST9999"

    ticket_in = AssistanceTicketCreate(
        ticket_type="LOST_KEY",
        reporter_name=student.full_name,
        reporter_phone="+91 91234 56789",
        reporter_role="STUDENT",
        plate_number=student_plate,
        description="Left Honda key ring near Student Union cafeteria steps",
        location_details="Cafeteria steps & North Lot A-12",
        attachment_url="data:image/jpeg;base64,/9j/4AAQSkZJRg==",
        priority="HIGH"
    )
    tck_res = create_assistance_ticket(ticket_in=ticket_in, db=db, current_user=student)
    assert tck_res["success"] is True
    assert "TCK-" in tck_res["ticket_number"]

    ticket_id = tck_res["ticket_id"]

    upd_res = update_assistance_ticket(
        ticket_id=ticket_id,
        ticket_update=AssistanceTicketUpdate(
            status="IN_PROGRESS",
            notes="Security officer dispatched to check cafeteria lost-and-found desk."
        ),
        db=db,
        current_user=security
    )
    assert upd_res["status"] == "IN_PROGRESS"

    contact_res = contact_verified_owner(
        ticket_id=ticket_id,
        payload=ContactOwnerRequest(
            channel="PHONE",
            notes="Called student. Inquired if key had blue lanyard. Student confirmed."
        ),
        db=db,
        current_user=security
    )
    assert contact_res["success"] is True

    contact_audit = db.query(AuditLog).filter(
        AuditLog.action == "OWNER_CONTACTED",
        AuditLog.entity_id == str(ticket_id)
    ).first()
    assert contact_audit is not None
    db.close()

def test_priority_categories_policy():
    cats = get_priority_categories()
    cat_keys = [c["category"] for c in cats]
    for required in ["ACCESSIBLE", "EMERGENCY", "FACULTY", "VISITOR", "GENERAL"]:
        assert required in cat_keys

def test_safety_policy_emergency_slot_route_blocked():
    db, admin, security, student, faculty, zone, slot = get_test_fixtures()
    emergency_slot = db.query(ParkingSlot).filter(ParkingSlot.slot_type == "EMERGENCY").first()
    if not emergency_slot:
        emergency_slot = ParkingSlot(
            zone_id=zone.id,
            slot_number=f"EMERG-{uuid.uuid4().hex[:4]}",
            slot_type="EMERGENCY",
            is_occupied=False,
            is_reserved=False
        )
        db.add(emergency_slot)
        db.commit()

    emergency_blocked = False
    try:
        create_priority_reservation(
            res_in=PriorityReservationCreate(
                zone_id=zone.id,
                slot_id=emergency_slot.id,
                reservation_type="FACULTY",
                plate_number="KA01ST1234",
                driver_name="Test Driver",
                end_time=datetime.datetime.utcnow() + datetime.timedelta(hours=2)
            ),
            db=db,
            current_user=student
        )
    except HTTPException as e:
        if e.status_code == 400 and "emergency" in e.detail.lower():
            emergency_blocked = True

    assert emergency_blocked is True, "Normal reservation MUST be blocked from reserving emergency slots"
    db.close()

def test_authorized_priority_reservation_and_expiry():
    db, admin, security, student, faculty, zone, slot = get_test_fixtures()
    regular_slot = db.query(ParkingSlot).filter(
        ParkingSlot.slot_type != "EMERGENCY",
        ParkingSlot.is_reserved == False
    ).first()

    valid_res = create_priority_reservation(
        res_in=PriorityReservationCreate(
            zone_id=zone.id,
            slot_id=regular_slot.id if regular_slot else None,
            reservation_type="FACULTY",
            plate_number=f"KA01FC{uuid.uuid4().hex[:4].upper()}",
            driver_name="Prof. Ananya Sharma",
            end_time=datetime.datetime.utcnow() + datetime.timedelta(hours=4),
            reason="Guest lecture keynote in Main Auditorium"
        ),
        db=db,
        current_user=faculty or admin
    )
    assert valid_res["success"] is True
    res_id = valid_res["reservation_id"]

    db_res = db.query(PriorityReservation).filter(PriorityReservation.id == res_id).first()
    db_res.end_time = datetime.datetime.utcnow() - datetime.timedelta(minutes=10)
    db.commit()

    all_res = get_priority_reservations(db=db)
    expired_item = next((r for r in all_res if r["id"] == res_id), None)
    assert expired_item is not None
    assert expired_item["status"] == "EXPIRED"
    db.close()

def test_restricted_slot_violation_and_alert():
    db, admin, security, student, faculty, zone, slot = get_test_fixtures()
    accessible_slot = db.query(ParkingSlot).filter(ParkingSlot.slot_type == "HANDICAP").first()
    if not accessible_slot:
        accessible_slot = ParkingSlot(
            zone_id=zone.id,
            slot_number=f"ACC-{uuid.uuid4().hex[:4]}",
            slot_type="HANDICAP",
            is_occupied=True,
            is_reserved=False
        )
        db.add(accessible_slot)
        db.commit()

    violating_plate = f"UNAUTH-{uuid.uuid4().hex[:4].upper()}"
    unauth_check = check_restricted_slot_violation(
        payload=RestrictedSlotCheckRequest(
            slot_id=accessible_slot.id,
            detected_plate=violating_plate
        ),
        db=db,
        current_user=security
    )
    assert unauth_check.violation_detected is True
    assert unauth_check.is_authorized is False
    assert "Unauthorized Vehicle Violation" in unauth_check.alert_message

    viol_alert = db.query(OvercrowdingAlert).filter(
        OvercrowdingAlert.zone_id == accessible_slot.zone_id,
        OvercrowdingAlert.message.ilike(f"%{violating_plate}%")
    ).first()
    assert viol_alert is not None
    db.close()

def test_priority_manual_override_and_audit():
    db, admin, security, student, faculty, zone, slot = get_test_fixtures()
    res = db.query(PriorityReservation).first()
    assert res is not None

    override_msg = "Reassigned to VIP Plaza due to visiting chancellor convoy"
    over_res = override_priority_reservation(
        res_id=res.id,
        payload=PriorityReservationOverrideRequest(
            override_reason=override_msg
        ),
        db=db,
        current_user=admin
    )
    assert over_res["success"] is True

    over_audit = db.query(AuditLog).filter(
        AuditLog.action == "PRIORITY_OVERRIDE",
        AuditLog.entity_id == str(res.id)
    ).first()
    assert over_audit is not None
    assert override_msg in over_audit.details
    db.close()

def test_priority_parking_report():
    db, admin, security, student, faculty, zone, slot = get_test_fixtures()
    rep = get_priority_parking_report(db=db)
    assert "report_title" in rep
    assert "total_priority_bays" in rep
    assert "category_breakdown" in rep
    assert "status_breakdown" in rep
    db.close()

if __name__ == "__main__":
    print("Running Assistance & Priority Parking Tests...")
    test_authorized_vehicle_location_search()
    print("[PASS] test_authorized_vehicle_location_search")
    test_privacy_enforcement_and_audit()
    print("[PASS] test_privacy_enforcement_and_audit")
    test_assistance_ticket_lifecycle_and_owner_contact()
    print("[PASS] test_assistance_ticket_lifecycle_and_owner_contact")
    test_priority_categories_policy()
    print("[PASS] test_priority_categories_policy")
    test_safety_policy_emergency_slot_route_blocked()
    print("[PASS] test_safety_policy_emergency_slot_route_blocked")
    test_authorized_priority_reservation_and_expiry()
    print("[PASS] test_authorized_priority_reservation_and_expiry")
    test_restricted_slot_violation_and_alert()
    print("[PASS] test_restricted_slot_violation_and_alert")
    test_priority_manual_override_and_audit()
    print("[PASS] test_priority_manual_override_and_audit")
    test_priority_parking_report()
    print("[PASS] test_priority_parking_report")
    print("\nALL ASSISTANCE & PRIORITY PARKING TESTS COMPLETED SUCCESSFULLY!")
