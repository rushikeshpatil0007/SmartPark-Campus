import sqlite3
import os

from backend.app.database import engine, Base, SessionLocal
from backend.app.models.models import RouteCondition, CollegeTimetable

def migrate_db():
    db_path = "campus_parking.db"
    if os.path.exists(db_path):
        con = sqlite3.connect(db_path)
        cur = con.cursor()
        
        cols = [r[1] for r in cur.execute("PRAGMA table_info(ai_detection_events)").fetchall()]
        additions = [
            ("gate_type", "VARCHAR(20) DEFAULT 'ENTRY'"),
            ("cropped_plate_url", "TEXT"),
            ("anpr_provider", "VARCHAR(50) DEFAULT 'opencv_anpr'"),
            ("matched_user_id", "INTEGER"),
            ("matched_vehicle_owner", "VARCHAR(100)"),
            ("reviewed_by_user_id", "INTEGER"),
            ("reviewed_at", "DATETIME")
        ]
        
        for c, t in additions:
            if c not in cols:
                cur.execute(f"ALTER TABLE ai_detection_events ADD COLUMN {c} {t}")
                print(f"Added column {c} ({t}) to ai_detection_events")

        # Migrate assistance_tickets columns
        tck_cols = [r[1] for r in cur.execute("PRAGMA table_info(assistance_tickets)").fetchall()]
        tck_additions = [
            ("description", "TEXT"),
            ("attachment_url", "TEXT"),
            ("last_verified_zone", "VARCHAR(100)"),
            ("last_verified_slot", "VARCHAR(50)"),
            ("contact_log", "TEXT")
        ]
        for c, t in tck_additions:
            if c not in tck_cols:
                cur.execute(f"ALTER TABLE assistance_tickets ADD COLUMN {c} {t}")
                print(f"Added column {c} ({t}) to assistance_tickets")

        # Migrate priority_reservations columns
        res_cols = [r[1] for r in cur.execute("PRAGMA table_info(priority_reservations)").fetchall()]
        res_additions = [
            ("driver_phone", "VARCHAR(50)"),
            ("is_emergency_route", "BOOLEAN DEFAULT 0"),
            ("override_by_user_id", "INTEGER"),
            ("override_reason", "VARCHAR(255)"),
            ("override_at", "DATETIME")
        ]
        for c, t in res_additions:
            if c not in res_cols:
                cur.execute(f"ALTER TABLE priority_reservations ADD COLUMN {c} {t}")
                print(f"Added column {c} ({t}) to priority_reservations")

        # Migrate cameras columns
        cam_cols = [r[1] for r in cur.execute("PRAGMA table_info(cameras)").fetchall()]
        cam_additions = [
            ("gate_name", "VARCHAR(100) DEFAULT 'North Gate A'"),
            ("stream_status", "VARCHAR(50) DEFAULT 'CONNECTED'"),
            ("ai_processing_status", "VARCHAR(50) DEFAULT 'ACTIVE'"),
            ("storage_used_gb", "FLOAT DEFAULT 650.0"),
            ("storage_total_gb", "FLOAT DEFAULT 1000.0"),
            ("retention_days", "INTEGER DEFAULT 30"),
            ("stream_credentials_secret", "VARCHAR(255)")
        ]
        for c, t in cam_additions:
            if c not in cam_cols:
                cur.execute(f"ALTER TABLE cameras ADD COLUMN {c} {t}")
                print(f"Added column {c} ({t}) to cameras")

        con.commit()
        con.close()

    # Ensure all tables exist
    Base.metadata.create_all(bind=engine)

    # Seed initial route conditions and college timetable if empty
    db = SessionLocal()
    try:
        if db.query(RouteCondition).count() == 0:
            routes = [
                RouteCondition(
                    route_name="North Ring Road Arterial",
                    zone_code="ZONE-NORTH",
                    target_gate="North Gate A",
                    capacity_vehicles_per_min=24,
                    is_lane_blocked=False,
                    pedestrian_crossing_active=False,
                    pedestrian_volume="LOW",
                    safety_score=0.98
                ),
                RouteCondition(
                    route_name="Engineering South Expressway",
                    zone_code="ZONE-ENG",
                    target_gate="South Gate",
                    capacity_vehicles_per_min=28,
                    is_lane_blocked=False,
                    pedestrian_crossing_active=False,
                    pedestrian_volume="LOW",
                    safety_score=0.95
                ),
                RouteCondition(
                    route_name="Central Quad Library Avenue",
                    zone_code="ZONE-VIP",
                    target_gate="North Gate B",
                    capacity_vehicles_per_min=16,
                    is_lane_blocked=False,
                    pedestrian_crossing_active=True,
                    pedestrian_volume="HIGH",
                    safety_score=0.72
                ),
                RouteCondition(
                    route_name="Sports Pavilion Loop East",
                    zone_code="ZONE-AUD",
                    target_gate="East Gate",
                    capacity_vehicles_per_min=18,
                    is_lane_blocked=True,
                    block_reason="Storm drain maintenance barrier across outer lane",
                    pedestrian_crossing_active=False,
                    pedestrian_volume="LOW",
                    safety_score=0.35
                ),
                RouteCondition(
                    route_name="Green Mobility Hub Connector",
                    zone_code="ZONE-EV",
                    target_gate="Admin VIP Gate",
                    capacity_vehicles_per_min=14,
                    is_lane_blocked=False,
                    pedestrian_crossing_active=False,
                    pedestrian_volume="LOW",
                    safety_score=0.94
                )
            ]
            db.add_all(routes)
            db.commit()
            print("Seeded default route conditions.")

        if db.query(CollegeTimetable).count() == 0:
            timetables = [
                CollegeTimetable(
                    department_or_batch="School of Engineering (Undergrad B.Tech)",
                    dismissal_time="16:30",
                    day_type="WEEKDAY",
                    expected_exit_volume=120,
                    primary_zone_code="ZONE-ENG",
                    notes="Lab classes end at 16:30. High two-wheeler & car departure volume."
                ),
                CollegeTimetable(
                    department_or_batch="School of Basic Sciences & Humanities",
                    dismissal_time="17:00",
                    day_type="WEEKDAY",
                    expected_exit_volume=85,
                    primary_zone_code="ZONE-A",
                    notes="Lecture blocks conclude at 17:00."
                ),
                CollegeTimetable(
                    department_or_batch="Management & Auditorium Events",
                    dismissal_time="17:15",
                    day_type="WEEKDAY",
                    expected_exit_volume=60,
                    primary_zone_code="ZONE-SPT",
                    notes="Seminar sessions and athletics training conclude."
                ),
                CollegeTimetable(
                    department_or_batch="Faculty, Administration & Research Scholars",
                    dismissal_time="18:00",
                    day_type="WEEKDAY",
                    expected_exit_volume=45,
                    primary_zone_code="ZONE-VIP",
                    notes="Executive offices and faculty chambers close at 18:00."
                )
            ]
            db.add_all(timetables)
            db.commit()
            print("Seeded college timetable schedule.")

        # Backfill camera gates & realistic telemetry
        from backend.app.models.models import Camera, DeviceHealth, DeviceIssueTicket, User
        import json
        import datetime

        cam_ng1 = db.query(Camera).filter(Camera.camera_code == "CAM-NG-01").first()
        if cam_ng1 and (not cam_ng1.gate_name or cam_ng1.storage_used_gb == 650.0):
            cam_ng1.gate_name = "North Gate A"
            cam_ng1.storage_used_gb = 890.0  # 89% -> triggers storage warning
            cam_ng1.storage_total_gb = 1000.0
            cam_ng1.stream_status = "CONNECTED"
            cam_ng1.ai_processing_status = "ACTIVE"

        cam_ng2 = db.query(Camera).filter(Camera.camera_code == "CAM-NG-02").first()
        if cam_ng2:
            cam_ng2.gate_name = "North Gate B"
            cam_ng2.storage_used_gb = 620.0
            cam_ng2.stream_status = "CONNECTED"
            cam_ng2.ai_processing_status = "ACTIVE"

        cam_eng1 = db.query(Camera).filter(Camera.camera_code == "CAM-ENG-01").first()
        if cam_eng1:
            cam_eng1.gate_name = "South Gate"
            cam_eng1.storage_used_gb = 540.0

        cam_vip = db.query(Camera).filter(Camera.camera_code == "CAM-VIP-01").first()
        if cam_vip:
            cam_vip.gate_name = "Admin Portico Gate"
            cam_vip.storage_used_gb = 965.0  # 96.5% -> triggers critical storage alert
            cam_vip.storage_total_gb = 1000.0

        cam_ev = db.query(Camera).filter(Camera.camera_code == "CAM-EV-01").first()
        if cam_ev:
            cam_ev.gate_name = "EV Quad Gate"
            cam_ev.stream_status = "DEGRADED"
            cam_ev.ai_processing_status = "PROCESSING_FAILURE"  # triggers AI processing failure alert
            cam_ev.storage_used_gb = 720.0

        cam_aud2 = db.query(Camera).filter(Camera.camera_code == "CAM-AUD-02").first()
        if cam_aud2:
            cam_aud2.gate_name = "Sports Complex Gate"
            cam_aud2.status = "OFFLINE"  # triggers camera failure alert
            cam_aud2.stream_status = "UNAVAILABLE"  # triggers unavailable stream alert
            cam_aud2.ai_processing_status = "PAUSED"
            cam_aud2.storage_used_gb = 210.0

        db.commit()

        # Seed initial device issues if empty
        if db.query(DeviceIssueTicket).count() == 0:
            admin_u = db.query(User).filter(User.role == "admin").first()
            sec_u = db.query(User).filter(User.role == "security").first()
            now = datetime.datetime.utcnow()

            initial_issues = [
                DeviceIssueTicket(
                    ticket_number="DEV-261028-001",
                    device_type="CAMERA",
                    camera_id=cam_aud2.id if cam_aud2 else None,
                    device_name="Sports Complex Gate Camera (CAM-AUD-02)",
                    issue_type="CAMERA_OFFLINE",
                    severity="CRITICAL",
                    title="Camera Signal Lost at Stadium West Entry",
                    description="Camera feed dropped at 14:30. Heartbeat watchdog reported connection timeout.",
                    reported_by_user_id=sec_u.id if sec_u else None,
                    reporter_name=sec_u.full_name if sec_u else "Security Dispatch",
                    reporter_email=sec_u.email if sec_u else "security@campus.edu",
                    assigned_to_user_id=sec_u.id if sec_u else None,
                    assigned_to_name=sec_u.full_name if sec_u else "Security Officer",
                    status="IN_PROGRESS",
                    history=json.dumps([
                        {"action": "REPORTED", "timestamp": (now - datetime.timedelta(hours=5)).isoformat(), "actor": "Security Dispatch", "role": "security", "notes": "Automated alarm registered."},
                        {"action": "ACKNOWLEDGED", "timestamp": (now - datetime.timedelta(hours=4)).isoformat(), "actor": sec_u.full_name if sec_u else "Officer", "role": "security", "notes": "Dispatched technician to check Ethernet PoE injector."},
                        {"action": "ASSIGNED", "timestamp": (now - datetime.timedelta(hours=3)).isoformat(), "actor": admin_u.full_name if admin_u else "Admin", "role": "admin", "notes": "Assigned to network repair team."}
                    ]),
                    created_at=now - datetime.timedelta(hours=5)
                ),
                DeviceIssueTicket(
                    ticket_number="DEV-261028-002",
                    device_type="CAMERA",
                    camera_id=cam_ng1.id if cam_ng1 else None,
                    device_name="North Gate A ANPR (CAM-NG-01)",
                    issue_type="STORAGE_FULL",
                    severity="HIGH",
                    title="NVR Recording Volume Storage Exceeding 85%",
                    description="Storage buffer reached 890 GB of 1000 GB allocation. Retention purge cycle advised.",
                    reported_by_user_id=admin_u.id if admin_u else None,
                    reporter_name=admin_u.full_name if admin_u else "System Administrator",
                    reporter_email=admin_u.email if admin_u else "admin@campus.edu",
                    status="ACKNOWLEDGED",
                    acknowledged_at=now - datetime.timedelta(hours=2),
                    acknowledged_by=admin_u.full_name if admin_u else "Admin",
                    history=json.dumps([
                        {"action": "REPORTED", "timestamp": (now - datetime.timedelta(hours=3)).isoformat(), "actor": "Storage Watchdog", "role": "system", "notes": "Volume threshold exceeded."},
                        {"action": "ACKNOWLEDGED", "timestamp": (now - datetime.timedelta(hours=2)).isoformat(), "actor": admin_u.full_name if admin_u else "Admin", "role": "admin", "notes": "Purge script queued for off-peak schedule."}
                    ]),
                    created_at=now - datetime.timedelta(hours=3)
                ),
                DeviceIssueTicket(
                    ticket_number="DEV-261028-003",
                    device_type="BOOM_BARRIER",
                    device_name="North Gate Inbound Barrier Relay",
                    issue_type="BARRIER_STUCK",
                    severity="MEDIUM",
                    title="Barrier Arm Intermittent Bounce on Lowering",
                    description="Boom arm bounces 5 degrees above horizontal upon closing. Limit switch calibration required.",
                    reported_by_user_id=sec_u.id if sec_u else None,
                    reporter_name=sec_u.full_name if sec_u else "Security Officer",
                    reporter_email=sec_u.email if sec_u else "security@campus.edu",
                    status="RESOLVED",
                    resolution_notes="Re-tensioned mechanical balance spring and tightened pneumatic stop damper. Limit switch calibrated.",
                    resolved_at=now - datetime.timedelta(hours=1),
                    history=json.dumps([
                        {"action": "REPORTED", "timestamp": (now - datetime.timedelta(days=1)).isoformat(), "actor": "Officer Kumar", "role": "security", "notes": "Reported bounce delay."},
                        {"action": "RESOLVED", "timestamp": (now - datetime.timedelta(hours=1)).isoformat(), "actor": "Technician Sharma", "role": "staff", "notes": "Re-tensioned mechanical balance spring and tightened pneumatic stop damper. Limit switch calibrated."}
                    ]),
                    created_at=now - datetime.timedelta(days=1)
                )
            ]
            db.add_all(initial_issues)
            db.commit()
            print("Seeded initial device issue tickets.")
    finally:
        db.close()

    print("Database migration completed successfully.")

if __name__ == "__main__":
    migrate_db()
