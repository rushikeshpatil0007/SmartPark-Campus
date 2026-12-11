import datetime
from sqlalchemy.orm import Session
from backend.app.database import SessionLocal, Base, engine
from backend.app.models.models import (
    User, ParkingZone, ParkingSlot, VehicleSession, AIDetectionEvent,
    Camera, CameraHealthEvent, AssistanceTicket, PriorityReservation,
    OvercrowdingAlert, DeviceHealth, AuditLog, SystemSetting
)
from backend.app.api.deps import get_password_hash

def seed_database():
    Base.metadata.create_all(bind=engine)
    db: Session = SessionLocal()

    try:
        # Check if already seeded
        if db.query(User).filter(User.email == "admin@campus.edu").first():
            print("Database already contains seed data. Skipping.")
            return

        print("Seeding initial campus parking data...")

        # 1. Users
        users = [
            User(
                email="admin@campus.edu",
                hashed_password=get_password_hash("Admin@123"),
                full_name="Dr. Vikram Rao (Chief Administrator)",
                role="admin",
                department="Campus Operations",
                vehicle_number="KA01MJ7788",
                phone_number="+91 98765 43210",
                is_active=True
            ),
            User(
                email="security@campus.edu",
                hashed_password=get_password_hash("Security@123"),
                full_name="Officer Rajesh Kumar",
                role="security",
                department="Campus Security Command",
                vehicle_number="KA05AB1234",
                phone_number="+91 98765 43211",
                is_active=True
            ),
            User(
                email="prof.sharma@campus.edu",
                hashed_password=get_password_hash("Faculty@123"),
                full_name="Prof. Ananya Sharma",
                role="faculty",
                department="Computer Science & Engineering",
                vehicle_number="KA03EF9012",
                phone_number="+91 98765 43212",
                is_active=True
            ),
            User(
                email="alex.student@campus.edu",
                hashed_password=get_password_hash("Student@123"),
                full_name="Alex Fernandes",
                role="student",
                department="Mechanical Engineering",
                vehicle_number="KA04XY5678",
                phone_number="+91 98765 43213",
                is_active=True
            )
        ]
        db.add_all(users)
        db.commit()

        # 2. Parking Zones
        zones = [
            ParkingZone(
                code="ZONE-NORTH",
                name="North Gate Primary Lot",
                description="Primary commuter and staff parking near Main Gate",
                category="GENERAL",
                total_capacity=30,
                hourly_rate=20.0,
                color_hex="#3B82F6",
                warning_threshold_pct=75.0,
                critical_threshold_pct=90.0,
                is_active=True
            ),
            ParkingZone(
                code="ZONE-ENG",
                name="South Engineering Complex",
                description="Engineering faculty, labs, and student parking",
                category="STUDENT",
                total_capacity=35,
                hourly_rate=15.0,
                color_hex="#10B981",
                warning_threshold_pct=80.0,
                critical_threshold_pct=92.0,
                is_active=True
            ),
            ParkingZone(
                code="ZONE-VIP",
                name="Admin & Faculty VIP Plaza",
                description="Reserved faculty bays and visiting dignitaries",
                category="FACULTY_VIP",
                total_capacity=15,
                hourly_rate=0.0,
                color_hex="#8B5CF6",
                warning_threshold_pct=85.0,
                critical_threshold_pct=95.0,
                is_active=True
            ),
            ParkingZone(
                code="ZONE-EV",
                name="EV Green Mobility Hub",
                description="Dedicated Level-2 and DC Fast Charging parking bays",
                category="EV_CHARGING",
                total_capacity=12,
                hourly_rate=25.0,
                color_hex="#06B6D4",
                warning_threshold_pct=80.0,
                critical_threshold_pct=90.0,
                is_active=True
            ),
            ParkingZone(
                code="ZONE-AUD",
                name="Central Auditorium & Sports Pavilion",
                description="Visitor and event overflow parking area",
                category="GENERAL",
                total_capacity=25,
                hourly_rate=20.0,
                color_hex="#F59E0B",
                warning_threshold_pct=70.0,
                critical_threshold_pct=85.0,
                is_active=True
            )
        ]
        db.add_all(zones)
        db.commit()

        # 3. Parking Slots for each Zone
        slots = []
        for zone in zones:
            for i in range(1, zone.total_capacity + 1):
                slot_type = "STANDARD"
                is_reserved = False
                if zone.category == "EV_CHARGING":
                    slot_type = "EV"
                elif zone.category == "FACULTY_VIP":
                    slot_type = "VIP"
                    is_reserved = (i <= 5)
                elif i == 1:
                    slot_type = "HANDICAP"
                    is_reserved = True
                elif i % 5 == 0:
                    slot_type = "MOTORCYCLE"

                # Pre-occupy some slots realistically
                is_occ = (i % 3 == 0 or i % 7 == 0)
                plate = f"KA01M{1000 + i}" if is_occ else None

                slot = ParkingSlot(
                    zone_id=zone.id,
                    slot_number=f"{zone.code[:4]}-{i:02d}",
                    slot_type=slot_type,
                    floor_level="G" if i <= 20 else "Level 1",
                    is_occupied=is_occ,
                    is_reserved=is_reserved,
                    sensor_id=f"SENS-{zone.code[:3]}-{i:03d}",
                    current_plate=plate,
                    last_status_change=datetime.datetime.utcnow() - datetime.timedelta(minutes=i * 12)
                )
                slots.append(slot)

        db.add_all(slots)
        db.commit()

        # 4. CCTV Cameras
        cameras = [
            Camera(
                camera_code="CAM-NG-01",
                name="North Gate Inbound ANPR",
                location="Main North Entrance Gate A",
                zone_id=zones[0].id,
                stream_url="rtsp://campus-cctv.local:554/live/north_gate_in",
                ip_address="192.168.10.11",
                status="ONLINE",
                fps=30,
                resolution="1080p (1920x1080)",
                is_simulated=False
            ),
            Camera(
                camera_code="CAM-NG-02",
                name="North Gate Outbound Exit",
                location="Main North Exit Barrier",
                zone_id=zones[0].id,
                stream_url="rtsp://campus-cctv.local:554/live/north_gate_out",
                ip_address="192.168.10.12",
                status="ONLINE",
                fps=30,
                resolution="1080p (1920x1080)",
                is_simulated=False
            ),
            Camera(
                camera_code="CAM-ENG-01",
                name="South Engineering Entrance",
                location="Engineering Block Gate 3",
                zone_id=zones[1].id,
                stream_url="rtsp://campus-cctv.local:554/live/eng_entry",
                ip_address="192.168.10.21",
                status="ONLINE",
                fps=25,
                resolution="1080p (1920x1080)",
                is_simulated=False
            ),
            Camera(
                camera_code="CAM-ENG-02",
                name="Engineering Yard Overhead",
                location="Engineering Courtyard Pole 4",
                zone_id=zones[1].id,
                stream_url="rtsp://campus-cctv.local:554/live/eng_yard",
                ip_address="192.168.10.22",
                status="ONLINE",
                fps=30,
                resolution="2K (2560x1440)",
                is_simulated=False
            ),
            Camera(
                camera_code="CAM-VIP-01",
                name="Faculty VIP Plaza Security",
                location="Administrative Block Portico",
                zone_id=zones[2].id,
                stream_url="rtsp://campus-cctv.local:554/live/vip_plaza",
                ip_address="192.168.10.31",
                status="ONLINE",
                fps=30,
                resolution="4K (3840x2160)",
                is_simulated=False
            ),
            Camera(
                camera_code="CAM-EV-01",
                name="EV Hub High-Speed Charging Bay",
                location="Green Energy Quad Hub",
                zone_id=zones[3].id,
                stream_url="rtsp://campus-cctv.local:554/live/ev_hub",
                ip_address="192.168.10.41",
                status="DEGRADED",
                fps=15,
                resolution="720p (1280x720)",
                is_simulated=True
            ),
            Camera(
                camera_code="CAM-AUD-01",
                name="Auditorium Perimeter North",
                location="Auditorium Parking Loop",
                zone_id=zones[4].id,
                stream_url="rtsp://campus-cctv.local:554/live/aud_north",
                ip_address="192.168.10.51",
                status="ONLINE",
                fps=30,
                resolution="1080p (1920x1080)",
                is_simulated=False
            ),
            Camera(
                camera_code="CAM-AUD-02",
                name="Sports Complex Gate",
                location="Stadium West Entry",
                zone_id=zones[4].id,
                stream_url="rtsp://campus-cctv.local:554/live/sports_gate",
                ip_address="192.168.10.52",
                status="OFFLINE",
                fps=0,
                resolution="1080p (1920x1080)",
                is_simulated=True
            ),
        ]
        db.add_all(cameras)
        db.commit()

        # 5. Camera Health Events
        camera_events = [
            CameraHealthEvent(
                camera_id=cameras[5].id,
                event_type="LOW_FPS",
                severity="WARNING",
                description="Frame rate dropped to 15 FPS due to network throttling",
                timestamp=datetime.datetime.utcnow() - datetime.timedelta(hours=2),
                resolved=False
            ),
            CameraHealthEvent(
                camera_id=cameras[7].id,
                event_type="OFFLINE_ALERT",
                severity="CRITICAL",
                description="Power loss or cable disconnect detected at Stadium West Entry",
                timestamp=datetime.datetime.utcnow() - datetime.timedelta(hours=4),
                resolved=False
            ),
            CameraHealthEvent(
                camera_id=cameras[0].id,
                event_type="RECOVERED",
                severity="INFO",
                description="Routine optical sensor calibration completed successfully",
                timestamp=datetime.datetime.utcnow() - datetime.timedelta(days=1),
                resolved=True
            )
        ]
        db.add_all(camera_events)

        # 6. Active and Historical Vehicle Sessions
        now = datetime.datetime.utcnow()
        sessions = [
            VehicleSession(
                session_code="SES-261028-101",
                plate_number="KA01MJ7788",
                vehicle_type="SUV",
                entry_time=now - datetime.timedelta(hours=3, minutes=15),
                entry_gate="North Gate A",
                zone_id=zones[2].id,
                slot_id=slots[65].id,
                status="ACTIVE",
                duration_minutes=195,
                fee_amount=0.0,
                payment_status="EXEMPT",
                is_simulated=False,
                notes="Administrator official vehicle",
                fastag_rfid="FASTAG-KA01-7788-9901"
            ),
            VehicleSession(
                session_code="SES-261028-102",
                plate_number="KA03EF9012",
                vehicle_type="CAR",
                entry_time=now - datetime.timedelta(hours=2, minutes=40),
                entry_gate="North Gate B",
                zone_id=zones[2].id,
                slot_id=slots[66].id,
                status="ACTIVE",
                duration_minutes=160,
                fee_amount=0.0,
                payment_status="EXEMPT",
                is_simulated=False,
                notes="Faculty parking permit #CS-401",
                fastag_rfid="FASTAG-KA03-9012-4411"
            ),
            VehicleSession(
                session_code="SES-261028-103",
                plate_number="KA04XY5678",
                vehicle_type="MOTORCYCLE",
                entry_time=now - datetime.timedelta(hours=1, minutes=10),
                entry_gate="South Gate",
                zone_id=zones[1].id,
                slot_id=slots[35].id,
                status="ACTIVE",
                duration_minutes=70,
                fee_amount=20.0,
                payment_status="PENDING",
                is_simulated=False,
                notes="Student commuter semester pass"
            ),
            VehicleSession(
                session_code="SES-261028-104",
                plate_number="MH12AB4920",
                vehicle_type="EV",
                entry_time=now - datetime.timedelta(minutes=45),
                entry_gate="North Gate A",
                zone_id=zones[3].id,
                slot_id=slots[80].id,
                status="ACTIVE",
                duration_minutes=45,
                fee_amount=50.0,
                payment_status="PENDING",
                is_simulated=False,
                notes="Fast-charger Station #3 engaged"
            ),
            # Completed historical session
            VehicleSession(
                session_code="SES-261028-088",
                plate_number="DL01CA9912",
                vehicle_type="CAR",
                entry_time=now - datetime.timedelta(hours=5),
                exit_time=now - datetime.timedelta(hours=1),
                entry_gate="North Gate A",
                exit_gate="North Gate Exit",
                zone_id=zones[0].id,
                slot_id=slots[2].id,
                status="COMPLETED",
                duration_minutes=240,
                fee_amount=80.0,
                payment_status="PAID",
                is_simulated=False,
                notes="Visitor pass verified and settled via QR payment"
            )
        ]
        db.add_all(sessions)

        # 7. AI Detection Events
        ai_events = [
            AIDetectionEvent(
                timestamp=now - datetime.timedelta(minutes=45),
                camera_id=cameras[0].id,
                gate_name="North Gate A",
                detected_plate="MH12AB4920",
                raw_plate_ocr="MH12AB4920",
                confidence_score=0.97,
                vehicle_type="EV",
                bounding_box="{\"x\": 340, \"y\": 280, \"width\": 160, \"height\": 55}",
                is_simulated=False,
                review_status="VERIFIED"
            ),
            AIDetectionEvent(
                timestamp=now - datetime.timedelta(hours=1, minutes=10),
                camera_id=cameras[2].id,
                gate_name="South Engineering Gate",
                detected_plate="KA04XY5678",
                raw_plate_ocr="KA04XY567B",  # Slight OCR misread
                confidence_score=0.89,
                vehicle_type="MOTORCYCLE",
                bounding_box="{\"x\": 210, \"y\": 195, \"width\": 110, \"height\": 40}",
                is_simulated=False,
                review_status="CORRECTED",
                corrected_plate="KA04XY5678",
                correction_notes="Manual security correction of character '8' from 'B'"
            )
        ]
        db.add_all(ai_events)

        # 8. Security Assistance Tickets
        tickets = [
            AssistanceTicket(
                ticket_number="TCK-261028-001",
                ticket_type="LOST_VEHICLE",
                reporter_name="Rahul Verma (Visiting Scholar)",
                reporter_phone="+91 99887 76655",
                reporter_role="VISITOR",
                plate_number="DL03XY1199",
                vehicle_description="White Hyundai Creta, red ribbon on mirror",
                location_details="Parked around 10:30 AM near Auditorium or North Gate",
                priority="HIGH",
                status="IN_PROGRESS",
                assigned_officer_id=users[1].id,
                notes="Security officer reviewing CCTV footage from Camera CAM-AUD-01",
                created_at=now - datetime.timedelta(hours=1, minutes=30)
            ),
            AssistanceTicket(
                ticket_number="TCK-261028-002",
                ticket_type="LOST_KEY",
                reporter_name="Pooja Hegde",
                reporter_phone="+91 98112 23344",
                reporter_role="STUDENT",
                plate_number="KA05PQ8821",
                vehicle_description="Silver Honda Activa with cartoon keychain",
                location_details="South Engineering Bike Bay Level G",
                priority="MEDIUM",
                status="OPEN",
                notes="Keys dropped between parking and Library entrance walkway",
                created_at=now - datetime.timedelta(minutes=50)
            ),
            AssistanceTicket(
                ticket_number="TCK-261027-045",
                ticket_type="WRONG_PARKING",
                reporter_name="Officer Rajesh Kumar",
                reporter_phone="+91 98765 43211",
                reporter_role="STAFF",
                plate_number="TN09JJ3411",
                vehicle_description="Black Sedan parked across two handicap slots",
                location_details="Admin VIP Plaza Slot #1 & #2",
                priority="URGENT",
                status="RESOLVED",
                assigned_officer_id=users[1].id,
                notes="Vehicle owner paged and relocated to General Lot",
                resolution_summary="Driver cooperated, parking warning issued and logged into audit.",
                created_at=now - datetime.timedelta(days=1),
                resolved_at=now - datetime.timedelta(days=1, hours=-1)
            )
        ]
        db.add_all(tickets)

        # 9. Priority Reservations
        reservations = [
            PriorityReservation(
                user_id=users[2].id,
                slot_id=slots[67].id,
                zone_id=zones[2].id,
                reservation_type="FACULTY",
                plate_number="KA03EF9012",
                driver_name="Prof. Ananya Sharma",
                start_time=now - datetime.timedelta(hours=4),
                end_time=now + datetime.timedelta(hours=6),
                reason="Department Board of Studies Meeting & Accreditation Visit",
                status="ACTIVE"
            ),
            PriorityReservation(
                user_id=users[0].id,
                slot_id=slots[68].id,
                zone_id=zones[2].id,
                reservation_type="VIP_GUEST",
                plate_number="DL01VIP001",
                driver_name="Guest of Honour - University Chancellor",
                start_time=now + datetime.timedelta(hours=1),
                end_time=now + datetime.timedelta(hours=5),
                reason="Annual Convocation Planning Address",
                status="ACTIVE"
            )
        ]
        db.add_all(reservations)

        # 10. Overcrowding Alerts
        alerts = [
            OvercrowdingAlert(
                zone_id=zones[0].id,
                alert_level="WARNING",
                current_occupancy_pct=83.3,
                message="North Gate Lot occupancy reached 83.3%. Recommend directing traffic to Auditorium Zone.",
                is_active=True,
                triggered_at=now - datetime.timedelta(minutes=25)
            )
        ]
        db.add_all(alerts)

        # 11. Device Health
        devices = [
            DeviceHealth(
                device_code="DEV-BB-NG01",
                device_name="North Gate Boom Barrier Inbound",
                device_type="BOOM_BARRIER",
                location="North Gate Entrance",
                status="OPERATIONAL",
                battery_level=100,
                last_ping=now,
                firmware_version="v3.1.2",
                uptime_days=62.4
            ),
            DeviceHealth(
                device_code="DEV-BB-NG02",
                device_name="North Gate Fastag Exit Barrier",
                device_type="BOOM_BARRIER",
                location="North Gate Exit",
                status="OPERATIONAL",
                battery_level=100,
                last_ping=now,
                firmware_version="v3.1.2",
                uptime_days=62.4
            ),
            DeviceHealth(
                device_code="DEV-LED-NG01",
                device_name="North Entrance VMS Space Display",
                device_type="LED_DISPLAY",
                location="Main North Approach Road",
                status="OPERATIONAL",
                battery_level=95,
                last_ping=now,
                firmware_version="v1.8.0",
                uptime_days=118.0
            ),
            DeviceHealth(
                device_code="DEV-RFID-01",
                device_name="Fastag RFID Reader Gate A",
                device_type="RFID_READER",
                location="North Gate Inbound Overhead",
                status="OPERATIONAL",
                battery_level=100,
                last_ping=now,
                firmware_version="v4.0.0",
                uptime_days=45.1
            ),
            DeviceHealth(
                device_code="DEV-SENS-HUB",
                device_name="LoRaWAN Ultrasonic Gateway South",
                device_type="SENSOR_ULTRASONIC",
                location="Engineering Courtyard Hub",
                status="WARNING",
                battery_level=42,
                last_ping=now - datetime.timedelta(minutes=15),
                firmware_version="v2.2.0",
                uptime_days=29.8
            )
        ]
        db.add_all(devices)

        # 12. System Settings
        settings_rows = [
            SystemSetting(setting_key="SIMULATION_ENABLED", setting_value="true", description="Enable simulated sensor and gate activity when physical hardware is offline"),
            SystemSetting(setting_key="OCCUPANCY_WARNING_THRESHOLD", setting_value="75", description="Percentage occupancy threshold to trigger caution status on dashboard"),
            SystemSetting(setting_key="OCCUPANCY_CRITICAL_THRESHOLD", setting_value="90", description="Percentage occupancy threshold to trigger urgent overcrowding alert"),
            SystemSetting(setting_key="HOURLY_PARKING_FEE", setting_value="20", description="Standard hourly parking charge for visitors in INR"),
            SystemSetting(setting_key="AUTO_BARRIER_OPEN_WHITELIST", setting_value="true", description="Automatically open barrier for verified faculty and VIP registrations"),
            SystemSetting(setting_key="CONGESTION_QUEUE_LIMIT", setting_value="5", description="Number of waiting vehicles at gate before marking congestion as severe")
        ]
        db.add_all(settings_rows)

        # 13. Audit Log
        db.add(AuditLog(
            user_id=users[0].id,
            user_email="admin@campus.edu",
            action="SYSTEM_INITIALIZED",
            entity_type="SYSTEM",
            entity_id="1",
            details="Campus Smart Parking System initialized with full zone schema and seed records.",
            ip_address="127.0.0.1",
            timestamp=now
        ))

        db.commit()
        print("Database seed completed successfully!")

    except Exception as e:
        db.rollback()
        print(f"Error seeding database: {e}")
    finally:
        db.close()
