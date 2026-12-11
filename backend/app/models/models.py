import datetime
from sqlalchemy import (
    Column, Integer, String, Float, Boolean, DateTime, ForeignKey, Text, Enum
)
from sqlalchemy.orm import relationship
from backend.app.database import Base

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    full_name = Column(String(255), nullable=False)
    role = Column(String(50), default="student", nullable=False)  # admin, security, faculty, student
    department = Column(String(100), nullable=True)
    vehicle_number = Column(String(50), nullable=True)
    phone_number = Column(String(50), nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    tickets_reported = relationship("AssistanceTicket", back_populates="reporter_user", foreign_keys="AssistanceTicket.reporter_user_id")
    tickets_assigned = relationship("AssistanceTicket", back_populates="assigned_officer", foreign_keys="AssistanceTicket.assigned_officer_id")
    reservations = relationship("PriorityReservation", back_populates="user", foreign_keys="PriorityReservation.user_id")
    audit_logs = relationship("AuditLog", back_populates="user")


class ParkingZone(Base):
    __tablename__ = "parking_zones"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(50), unique=True, index=True, nullable=False)  # e.g., ZONE-A, ZONE-ENG
    name = Column(String(100), nullable=False)
    description = Column(String(255), nullable=True)
    category = Column(String(50), default="GENERAL")  # GENERAL, FACULTY_VIP, STUDENT, EV_CHARGING, HANDICAP
    total_capacity = Column(Integer, default=50)
    hourly_rate = Column(Float, default=15.0)
    color_hex = Column(String(20), default="#3B82F6")
    warning_threshold_pct = Column(Float, default=75.0)
    critical_threshold_pct = Column(Float, default=90.0)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    slots = relationship("ParkingSlot", back_populates="zone", cascade="all, delete-orphan")
    sessions = relationship("VehicleSession", back_populates="zone")
    alerts = relationship("OvercrowdingAlert", back_populates="zone")
    cameras = relationship("Camera", back_populates="zone")


class ParkingSlot(Base):
    __tablename__ = "parking_slots"

    id = Column(Integer, primary_key=True, index=True)
    zone_id = Column(Integer, ForeignKey("parking_zones.id", ondelete="CASCADE"), nullable=False)
    slot_number = Column(String(50), nullable=False)  # e.g., A-01, ENG-12
    slot_type = Column(String(50), default="STANDARD")  # STANDARD, EV, HANDICAP, VIP, MOTORCYCLE
    floor_level = Column(String(20), default="G")
    is_occupied = Column(Boolean, default=False)
    is_reserved = Column(Boolean, default=False)
    sensor_id = Column(String(50), nullable=True)
    current_plate = Column(String(50), nullable=True)
    last_status_change = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    zone = relationship("ParkingZone", back_populates="slots")
    current_session = relationship("VehicleSession", back_populates="slot", uselist=False)
    reservations = relationship("PriorityReservation", back_populates="slot")


class VehicleSession(Base):
    __tablename__ = "vehicle_sessions"

    id = Column(Integer, primary_key=True, index=True)
    session_code = Column(String(50), unique=True, index=True, nullable=False)
    plate_number = Column(String(50), index=True, nullable=False)
    vehicle_type = Column(String(50), default="CAR")  # CAR, MOTORCYCLE, SUV, BUS, EV
    entry_time = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    exit_time = Column(DateTime, nullable=True)
    entry_gate = Column(String(50), default="North Gate A")
    exit_gate = Column(String(50), nullable=True)
    zone_id = Column(Integer, ForeignKey("parking_zones.id"), nullable=True)
    slot_id = Column(Integer, ForeignKey("parking_slots.id"), nullable=True)
    status = Column(String(50), default="ACTIVE")  # ACTIVE, COMPLETED, DISPUTED, FLAGGED
    duration_minutes = Column(Integer, default=0)
    fee_amount = Column(Float, default=0.0)
    payment_status = Column(String(50), default="PENDING")  # PENDING, PAID, EXEMPT
    is_simulated = Column(Boolean, default=False)
    notes = Column(Text, nullable=True)
    corrected_from_plate = Column(String(50), nullable=True)
    fastag_rfid = Column(String(100), nullable=True)

    # Relationships
    zone = relationship("ParkingZone", back_populates="sessions")
    slot = relationship("ParkingSlot", back_populates="current_session")


class AIDetectionEvent(Base):
    __tablename__ = "ai_detection_events"

    id = Column(Integer, primary_key=True, index=True)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    camera_id = Column(Integer, ForeignKey("cameras.id"), nullable=True)
    gate_name = Column(String(100), default="North Gate A")
    gate_type = Column(String(20), default="ENTRY")  # ENTRY, EXIT
    detected_plate = Column(String(50), nullable=False)
    raw_plate_ocr = Column(String(50), nullable=True)
    confidence_score = Column(Float, default=0.92)
    vehicle_type = Column(String(50), default="CAR")  # CAR, MOTORCYCLE, BUS, SUV, TRUCK, EV
    bounding_box = Column(String(255), nullable=True)  # JSON or comma-separated coordinates
    image_snapshot_url = Column(Text, nullable=True)
    cropped_plate_url = Column(Text, nullable=True)
    is_simulated = Column(Boolean, default=False)
    anpr_provider = Column(String(50), default="opencv_anpr")  # opencv_anpr, mock_anpr
    review_status = Column(String(50), default="VERIFIED")  # VERIFIED, CORRECTED, PENDING_VERIFICATION, REJECTED
    corrected_plate = Column(String(50), nullable=True)
    correction_notes = Column(String(255), nullable=True)
    matched_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    matched_vehicle_owner = Column(String(100), nullable=True)
    reviewed_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)

    # Relationships
    camera = relationship("Camera", back_populates="detections")
    matched_user = relationship("User", foreign_keys=[matched_user_id])
    reviewed_by = relationship("User", foreign_keys=[reviewed_by_user_id])


class Camera(Base):
    __tablename__ = "cameras"

    id = Column(Integer, primary_key=True, index=True)
    camera_code = Column(String(50), unique=True, nullable=False)
    name = Column(String(100), nullable=False)
    location = Column(String(150), nullable=False)
    gate_name = Column(String(100), default="North Gate A")
    zone_id = Column(Integer, ForeignKey("parking_zones.id"), nullable=True)
    stream_url = Column(String(255), nullable=True)
    ip_address = Column(String(50), default="192.168.10.11")
    status = Column(String(50), default="ONLINE")  # ONLINE, OFFLINE, DEGRADED, MAINTENANCE
    stream_status = Column(String(50), default="CONNECTED")  # CONNECTED, UNAVAILABLE, RECONNECTING, FAILED
    ai_processing_status = Column(String(50), default="ACTIVE")  # ACTIVE, IDLE, PROCESSING_FAILURE, PAUSED
    fps = Column(Integer, default=30)
    resolution = Column(String(50), default="1080p (1920x1080)")
    last_heartbeat = Column(DateTime, default=datetime.datetime.utcnow)
    storage_used_gb = Column(Float, default=650.0)
    storage_total_gb = Column(Float, default=1000.0)
    retention_days = Column(Integer, default=30)
    stream_credentials_secret = Column(String(255), nullable=True)  # Strictly server-side secret
    is_simulated = Column(Boolean, default=False)

    # Relationships
    zone = relationship("ParkingZone", back_populates="cameras")
    detections = relationship("AIDetectionEvent", back_populates="camera")
    health_events = relationship("CameraHealthEvent", back_populates="camera")
    issue_tickets = relationship("DeviceIssueTicket", back_populates="camera")


class CameraHealthEvent(Base):
    __tablename__ = "camera_health_events"

    id = Column(Integer, primary_key=True, index=True)
    camera_id = Column(Integer, ForeignKey("cameras.id"), nullable=False)
    event_type = Column(String(50), nullable=False)  # OFFLINE_ALERT, PACKET_LOSS, LOW_FPS, RECOVERED, REBOOT
    severity = Column(String(50), default="WARNING")  # INFO, WARNING, CRITICAL
    description = Column(String(255), nullable=False)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow)
    resolved = Column(Boolean, default=False)

    # Relationships
    camera = relationship("Camera", back_populates="health_events")


class AssistanceTicket(Base):
    __tablename__ = "assistance_tickets"

    id = Column(Integer, primary_key=True, index=True)
    ticket_number = Column(String(50), unique=True, index=True, nullable=False)
    ticket_type = Column(String(50), nullable=False)  # LOST_KEY, FORGOTTEN_LOCATION, VEHICLE_NOT_FOUND, OTHER, DAMAGE_REPORT
    reporter_name = Column(String(100), nullable=False)
    reporter_phone = Column(String(50), nullable=False)
    reporter_role = Column(String(50), default="STUDENT")  # FACULTY, STUDENT, VISITOR, STAFF
    reporter_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    plate_number = Column(String(50), nullable=True)
    description = Column(Text, nullable=True)
    vehicle_description = Column(String(255), nullable=True)
    location_details = Column(String(255), nullable=False)
    attachment_url = Column(Text, nullable=True)  # Base64 data URI or attachment URL
    last_verified_zone = Column(String(100), nullable=True)  # Retrieved from authorized parking session search
    last_verified_slot = Column(String(50), nullable=True)
    priority = Column(String(50), default="MEDIUM")  # LOW, MEDIUM, HIGH, URGENT
    status = Column(String(50), default="OPEN")  # OPEN, IN_PROGRESS, RESOLVED, CANCELLED
    assigned_officer_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    notes = Column(Text, nullable=True)
    resolution_summary = Column(Text, nullable=True)
    contact_log = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    resolved_at = Column(DateTime, nullable=True)

    # Relationships
    reporter_user = relationship("User", foreign_keys=[reporter_user_id], back_populates="tickets_reported")
    assigned_officer = relationship("User", foreign_keys=[assigned_officer_id], back_populates="tickets_assigned")


class PriorityReservation(Base):
    __tablename__ = "priority_reservations"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    slot_id = Column(Integer, ForeignKey("parking_slots.id"), nullable=True)
    zone_id = Column(Integer, ForeignKey("parking_zones.id"), nullable=False)
    reservation_type = Column(String(50), default="FACULTY")  # ACCESSIBLE, EMERGENCY, FACULTY, VISITOR, GENERAL
    plate_number = Column(String(50), nullable=False)
    driver_name = Column(String(100), nullable=False)
    driver_phone = Column(String(50), nullable=True)
    start_time = Column(DateTime, default=datetime.datetime.utcnow)
    end_time = Column(DateTime, nullable=False)
    reason = Column(String(255), nullable=True)
    status = Column(String(50), default="ACTIVE")  # ACTIVE, OCCUPIED, EXPIRED, CANCELLED
    is_emergency_route = Column(Boolean, default=False)
    override_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    override_reason = Column(String(255), nullable=True)
    override_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    user = relationship("User", foreign_keys=[user_id], back_populates="reservations")
    slot = relationship("ParkingSlot", back_populates="reservations")
    override_by = relationship("User", foreign_keys=[override_by_user_id])


class OvercrowdingAlert(Base):
    __tablename__ = "overcrowding_alerts"

    id = Column(Integer, primary_key=True, index=True)
    zone_id = Column(Integer, ForeignKey("parking_zones.id"), nullable=False)
    alert_level = Column(String(50), default="WARNING")  # WARNING, CRITICAL, EMERGENCY
    current_occupancy_pct = Column(Float, nullable=False)
    message = Column(String(255), nullable=False)
    is_active = Column(Boolean, default=True)
    triggered_at = Column(DateTime, default=datetime.datetime.utcnow)
    acknowledged_at = Column(DateTime, nullable=True)
    acknowledged_by = Column(String(100), nullable=True)

    # Relationships
    zone = relationship("ParkingZone", back_populates="alerts")


class DeviceHealth(Base):
    __tablename__ = "device_health"

    id = Column(Integer, primary_key=True, index=True)
    device_code = Column(String(50), unique=True, nullable=False)
    device_name = Column(String(100), nullable=False)
    device_type = Column(String(50), nullable=False)  # BOOM_BARRIER, SENSOR_ULTRASONIC, LED_DISPLAY, RFID_READER, ANPR_CAMERA
    location = Column(String(150), nullable=False)
    status = Column(String(50), default="OPERATIONAL")  # OPERATIONAL, WARNING, FAULT, OFFLINE
    battery_level = Column(Integer, default=100)  # Percentage
    last_ping = Column(DateTime, default=datetime.datetime.utcnow)
    firmware_version = Column(String(50), default="v2.4.1")
    uptime_days = Column(Float, default=45.2)

    # Relationships
    issue_tickets = relationship("DeviceIssueTicket", back_populates="device_health")


class DeviceIssueTicket(Base):
    __tablename__ = "device_issue_tickets"

    id = Column(Integer, primary_key=True, index=True)
    ticket_number = Column(String(50), unique=True, index=True, nullable=False)
    device_type = Column(String(50), nullable=False)  # CAMERA, BOOM_BARRIER, SENSOR_ULTRASONIC, LED_DISPLAY, RFID_READER, OTHER
    camera_id = Column(Integer, ForeignKey("cameras.id"), nullable=True)
    device_health_id = Column(Integer, ForeignKey("device_health.id"), nullable=True)
    device_name = Column(String(100), nullable=False)
    issue_type = Column(String(50), nullable=False)  # STREAM_DOWN, CAMERA_OFFLINE, AI_PROCESSING_ERROR, BARRIER_STUCK, STORAGE_FULL, SENSOR_UNRESPONSIVE, PHYSICAL_DAMAGE, OTHER
    severity = Column(String(50), default="MEDIUM")  # LOW, MEDIUM, HIGH, CRITICAL
    title = Column(String(150), nullable=False)
    description = Column(Text, nullable=False)
    reported_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    reporter_name = Column(String(100), nullable=False)
    reporter_email = Column(String(100), nullable=True)
    assigned_to_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    assigned_to_name = Column(String(100), nullable=True)
    status = Column(String(50), default="REPORTED")  # REPORTED, ACKNOWLEDGED, IN_PROGRESS, RESOLVED, CLOSED
    acknowledged_at = Column(DateTime, nullable=True)
    acknowledged_by = Column(String(100), nullable=True)
    resolution_notes = Column(Text, nullable=True)
    resolved_at = Column(DateTime, nullable=True)
    history = Column(Text, nullable=True)  # JSON-encoded array of timeline steps
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    camera = relationship("Camera", back_populates="issue_tickets")
    device_health = relationship("DeviceHealth", back_populates="issue_tickets")
    reported_by = relationship("User", foreign_keys=[reported_by_user_id])
    assigned_to = relationship("User", foreign_keys=[assigned_to_user_id])


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    user_email = Column(String(100), nullable=True)
    action = Column(String(100), nullable=False)  # e.g., PLATE_CORRECTED, SLOT_RESERVED, BARRIER_OVERRIDE
    entity_type = Column(String(50), nullable=False)  # SESSION, SLOT, TICKET, USER, SYSTEM
    entity_id = Column(String(50), nullable=True)
    details = Column(Text, nullable=True)
    ip_address = Column(String(50), default="127.0.0.1")
    timestamp = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    user = relationship("User", back_populates="audit_logs")


class SystemSetting(Base):
    __tablename__ = "system_settings"

    id = Column(Integer, primary_key=True, index=True)
    setting_key = Column(String(100), unique=True, nullable=False)
    setting_value = Column(String(255), nullable=False)
    description = Column(String(255), nullable=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow)


class RouteCondition(Base):
    __tablename__ = "route_conditions"

    id = Column(Integer, primary_key=True, index=True)
    route_name = Column(String(100), unique=True, nullable=False)  # e.g., North Ring Road, South Loop, Library Avenue
    zone_code = Column(String(50), nullable=False)  # Primary feeding zone, e.g. ZONE-A
    target_gate = Column(String(100), nullable=False)  # e.g. North Gate A
    capacity_vehicles_per_min = Column(Integer, default=20)
    is_lane_blocked = Column(Boolean, default=False)
    block_reason = Column(String(255), nullable=True)
    pedestrian_crossing_active = Column(Boolean, default=False)
    pedestrian_volume = Column(String(20), default="LOW")  # LOW, MEDIUM, HIGH
    safety_score = Column(Float, default=1.0)  # 0.0 to 1.0
    updated_at = Column(DateTime, default=datetime.datetime.utcnow)


class CollegeTimetable(Base):
    __tablename__ = "college_timetables"

    id = Column(Integer, primary_key=True, index=True)
    department_or_batch = Column(String(100), nullable=False)  # e.g. School of Engineering, Science Faculty
    dismissal_time = Column(String(20), nullable=False)  # e.g. 16:30, 17:00
    day_type = Column(String(20), default="WEEKDAY")  # WEEKDAY, WEEKEND, EXAM_DAY, EVENT_DAY
    expected_exit_volume = Column(Integer, default=60)
    primary_zone_code = Column(String(50), default="ZONE-ENG")
    is_active = Column(Boolean, default=True)
    notes = Column(String(255), nullable=True)


class ExitSequencePlan(Base):
    __tablename__ = "exit_sequence_plans"

    id = Column(Integer, primary_key=True, index=True)
    plan_code = Column(String(50), unique=True, index=True, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    planned_clearing_time = Column(DateTime, nullable=False)
    actual_clearing_time = Column(DateTime, nullable=True)
    status = Column(String(50), default="PENDING_APPROVAL")  # PENDING_APPROVAL, APPROVED, ACTIVE, OVERRIDDEN, COMPLETED
    timetable_event = Column(String(150), default="Campus End-of-Day Departure")
    total_vehicles_at_initiation = Column(Integer, default=0)
    vehicles_remaining = Column(Integer, default=0)
    peak_queue_recorded = Column(Integer, default=0)
    phases_json = Column(Text, nullable=False)  # JSON serialized list of phases, reasoning, safety checks
    reasoning_summary = Column(Text, nullable=True)
    safety_status = Column(String(50), default="SAFE")  # SAFE, CAUTION, ROUTE_RESTRICTED
    approved_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    approved_at = Column(DateTime, nullable=True)
    overridden_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    overridden_at = Column(DateTime, nullable=True)
    override_reason = Column(String(255), nullable=True)
    is_simulated = Column(Boolean, default=False)
    notes = Column(Text, nullable=True)

    # Relationships
    approved_by = relationship("User", foreign_keys=[approved_by_user_id])
    overridden_by = relationship("User", foreign_keys=[overridden_by_user_id])
