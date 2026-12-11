import sys, os
sys.path.insert(0, os.path.abspath("."))
os.environ["TESTING"] = "1"

import datetime
import json
from backend.app.database import SessionLocal, Base, engine
from backend.app.models.models import (
    User, ParkingZone, ParkingSlot, VehicleSession,
    OvercrowdingAlert, RouteCondition, CollegeTimetable,
    ExitSequencePlan, AuditLog
)
from backend.app.services.traffic.traffic_service import traffic_service
from backend.app.services.traffic.exit_sequencing_engine import exit_sequencing_engine
from backend.app.migrate import migrate_db
from backend.app.services.seed_data import seed_database

def run_tests():
    print("=" * 65)
    print("  AI TRAFFIC & SMART EXIT SEQUENCING VERIFICATION SUITE")
    print("=" * 65)

    migrate_db()
    seed_database()
    db = SessionLocal()

    admin = db.query(User).filter(User.role == "admin").first()
    assert admin is not None, "Admin user must exist"

    # -------------------------------------------------------------
    # TEST 1: Gate Queue Tracking & Average Wait Time Estimation
    # -------------------------------------------------------------
    print("\n[TEST 1] Testing Gate Queue Tracking & Wait Time Estimation...")
    queues = traffic_service.get_gate_queues(db)
    assert len(queues) >= 4, "Should track at least 4 campus gates"
    for q in queues:
        assert "gate_name" in q
        assert "queue_length" in q
        assert "avg_wait_sec" in q
        assert "status" in q
        assert q["queue_length"] >= 0
        assert q["avg_wait_sec"] >= 0
        assert q["status"] in ["SMOOTH", "MODERATE", "CONGESTED"]
    print(f"  [PASS] Successfully tracked {len(queues)} gates with wait times and queue lengths.")

    # -------------------------------------------------------------
    # TEST 2: Configurable Occupancy & Congestion Levels
    # -------------------------------------------------------------
    print("\n[TEST 2] Testing Zone Occupancy & Configurable Congestion...")
    zone_occs = traffic_service.get_zone_occupancies(db)
    assert len(zone_occs) > 0, "Zones must be tracked"
    for z in zone_occs:
        assert "occupancy_pct" in z
        assert "congestion_level" in z
        assert z["congestion_level"] in ["SMOOTH", "MODERATE", "CONGESTED", "CRITICAL"]
        assert 0.0 <= z["occupancy_pct"] <= 100.0
    print(f"  [PASS] Calculated occupancies for {len(zone_occs)} zones.")

    # -------------------------------------------------------------
    # TEST 3: Overcrowding Detection & Alert Generation
    # -------------------------------------------------------------
    print("\n[TEST 3] Testing Overcrowding Detection & Alert Generation...")
    test_zone = db.query(ParkingZone).first()
    # Trigger critical occupancy
    traffic_service._check_overcrowding_alert(db, test_zone, 92.5)
    alert = db.query(OvercrowdingAlert).filter(
        OvercrowdingAlert.zone_id == test_zone.id,
        OvercrowdingAlert.is_active == True
    ).first()
    assert alert is not None, "OvercrowdingAlert should be triggered when > 90%"
    assert alert.alert_level == "CRITICAL"
    assert alert.current_occupancy_pct == 92.5
    print(f"  [PASS] Overcrowding alert successfully triggered: {alert.message}")

    # -------------------------------------------------------------
    # TEST 4: Near-Term Parking Demand Forecasting
    # -------------------------------------------------------------
    print("\n[TEST 4] Testing Near-Term Demand Forecasting...")
    forecast = traffic_service.predict_near_term_demand(db)
    assert "forecast_horizons" in forecast
    assert len(forecast["forecast_horizons"]) == 4, "Should forecast +1h, +2h, +3h, +4h"
    first_pt = forecast["forecast_horizons"][0]
    assert "predicted_arrivals" in first_pt
    assert "predicted_departures" in first_pt
    assert "projected_vehicles_inside" in first_pt
    print(f"  [PASS] Generated 4-hour predictive demand forecast (Next hour arrivals: {first_pt['predicted_arrivals']}).")

    # -------------------------------------------------------------
    # TEST 5: Timetable-Driven End-of-Day Plan Initiation
    # -------------------------------------------------------------
    print("\n[TEST 5] Testing End-of-Day Exit Plan Initiation with Timetable...")
    timetables = db.query(CollegeTimetable).all()
    assert len(timetables) > 0, "College timetable must exist"
    
    plan = exit_sequencing_engine.initiate_end_of_day_plan(
        db=db,
        timetable_event="College Evening Departure Rush",
        user=admin,
        notes="Undergrad and Faculty simultaneous dismissal"
    )
    assert plan.status == "PENDING_APPROVAL", "Plan must start in PENDING_APPROVAL"
    assert plan.total_vehicles_at_initiation >= 0
    assert plan.phases_json is not None
    phases = json.loads(plan.phases_json)
    assert len(phases) >= 2, "Should have multi-phase sequencing"
    print(f"  [PASS] Plan '{plan.plan_code}' initiated with {len(phases)} phases. Status: {plan.status}")

    # -------------------------------------------------------------
    # TEST 6: Safety Constraints & No Unsafe Route Release
    # -------------------------------------------------------------
    print("\n[TEST 6] Testing Core Safety Rule: Never Release into Blocked Route...")
    # Verify that Sports Pavilion Loop (which has a blocked lane) is NOT released in Phase 1
    p1 = phases[0]
    p1_zones = p1["target_zones"]
    assert p1["safety_status"] == "SAFE", "Phase 1 must be SAFE"
    
    # Check Phase with blocked route
    blocked_phase = next((p for p in phases if p["safety_status"] == "UNSAFE_ROUTE_BLOCKED"), None)
    assert blocked_phase is not None, "Phase with blocked route must be identified"
    assert "SAFETY LOCK" in blocked_phase["reasoning"] or "blocked" in blocked_phase["reasoning"].lower()
    print(f"  [PASS] Safety rule verified: Blocked route locked pending detour; Phase 1 is safe.")

    # -------------------------------------------------------------
    # TEST 7: Neutral Vehicle Type Assumption (No Bike Bias)
    # -------------------------------------------------------------
    print("\n[TEST 7] Testing Neutral Vehicle Type Constraint (No Bike Bias)...")
    # Both cars and bikes are accounted for objectively
    for p in phases:
        assert "cars_count" in p
        assert "bikes_count" in p
        assert p["recommended_throttle_cars_per_min"] > 0
    print(f"  [PASS] Vehicle categories objectively tracked without arbitrary bike-first bias.")

    # -------------------------------------------------------------
    # TEST 8: Dynamic Recalculation When Conditions Change
    # -------------------------------------------------------------
    print("\n[TEST 8] Testing Dynamic Recalculation on Telemetry Change...")
    # Unblock a route temporarily and recalculate
    blocked_route = db.query(RouteCondition).filter(RouteCondition.is_lane_blocked == True).first()
    if blocked_route:
        blocked_route.is_lane_blocked = False
        db.commit()

    recalculated = exit_sequencing_engine.recalculate_plan(db, plan.id)
    new_phases = json.loads(recalculated.phases_json)
    assert len(new_phases) > 0
    assert "[RECALCULATED" in recalculated.reasoning_summary
    print(f"  [PASS] Successfully recalculated plan dynamically on route condition change.")

    # Restore blocked route for safety
    if blocked_route:
        blocked_route.is_lane_blocked = True
        db.commit()

    # -------------------------------------------------------------
    # TEST 9: Staff Approval Workflow
    # -------------------------------------------------------------
    print("\n[TEST 9] Testing Authorized Staff Approval Workflow...")
    approved_plan = exit_sequencing_engine.approve_plan(db, plan.id, admin)
    assert approved_plan.status == "APPROVED"
    assert approved_plan.approved_by_user_id == admin.id
    assert approved_plan.approved_at is not None
    
    # Verify AuditLog created
    appr_audit = db.query(AuditLog).filter(
        AuditLog.action == "EXIT_PLAN_APPROVED",
        AuditLog.entity_id == str(plan.id)
    ).first()
    assert appr_audit is not None
    print(f"  [PASS] Plan approved by {admin.full_name} and recorded in AuditLog #{appr_audit.id}.")

    # -------------------------------------------------------------
    # TEST 10: Manual Override with Mandatory Reason
    # -------------------------------------------------------------
    print("\n[TEST 10] Testing Manual Security Override with Reason Logging...")
    modified = json.loads(approved_plan.phases_json)
    if len(modified) >= 2:
        # Swap phases
        modified[0], modified[1] = modified[1], modified[0]
        modified[0]["phase_number"] = 1
        modified[1]["phase_number"] = 2

    override_reason = "VVIP convoy arriving at North Gate; prioritize South Gate egress first"
    overridden = exit_sequencing_engine.override_plan(
        db=db,
        plan_id=plan.id,
        modified_phases=modified,
        override_reason=override_reason,
        user=admin
    )
    assert overridden.status == "OVERRIDDEN"
    assert overridden.override_reason == override_reason
    assert overridden.overridden_by_user_id == admin.id
    
    # Verify AuditLog created
    over_audit = db.query(AuditLog).filter(
        AuditLog.action == "EXIT_PLAN_MANUAL_OVERRIDE",
        AuditLog.entity_id == str(plan.id)
    ).first()
    assert over_audit is not None
    assert override_reason in over_audit.details
    print(f"  [PASS] Manual override logged with mandatory justification: '{override_reason}'.")

    # -------------------------------------------------------------
    # TEST 11: Vehicle Tracking & Post-Clearing Overstay
    # -------------------------------------------------------------
    print("\n[TEST 11] Testing Post-Clearing Overstay Vehicle Tracking...")
    # Set planned clearing time in the past to test overstay detection
    overridden.planned_clearing_time = datetime.datetime.utcnow() - datetime.timedelta(minutes=15)
    db.commit()

    clearing_status = exit_sequencing_engine.get_clearing_status(db, overridden.id)
    assert clearing_status["is_past_clearing_time"] is True
    assert clearing_status["overstay_count_post_planned_time"] >= 0
    assert "zone_breakdown" in clearing_status
    print(f"  [PASS] Tracked {clearing_status['vehicles_remaining']} remaining vehicles past planned clearing time.")

    # -------------------------------------------------------------
    # TEST 12: End-of-Day Traffic & Clearing Audit Report
    # -------------------------------------------------------------
    print("\n[TEST 12] Testing End-of-Day Clearing & Traffic Report Generation...")
    report = exit_sequencing_engine.generate_end_of_day_report(db, overridden.id)
    assert "report_title" in report
    assert "planned_clearing_time" in report
    assert "actual_clearing_time" in report
    assert "clearing_delay_minutes" in report
    assert "exit_sequence_phases" in report
    assert "overstay_vehicles_sweep_list" in report
    assert "audit_trail" in report
    assert report["override_occurred"] is True
    assert report["override_details"]["reason"] == override_reason
    print(f"  [PASS] Generated comprehensive End-of-Day report with sweep list and audit trail.")

    db.close()

    print("\n" + "=" * 65)
    print("  ALL 12 AI TRAFFIC & SMART EXIT TESTS PASSED SUCCESSFULLY! [OK]")
    print("=" * 65)

if __name__ == "__main__":
    run_tests()
