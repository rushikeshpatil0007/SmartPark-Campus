from typing import Optional, List, Dict, Any
from datetime import datetime
from pydantic import BaseModel, EmailStr, Field

# ----------------- AUTH & USER -----------------
class Token(BaseModel):
    access_token: str
    token_type: str
    role: str
    user: Dict[str, Any]

class TokenData(BaseModel):
    email: Optional[str] = None
    role: Optional[str] = None

class UserBase(BaseModel):
    email: EmailStr
    full_name: str
    role: str = "student"  # admin, security, faculty, student
    department: Optional[str] = None
    vehicle_number: Optional[str] = None
    phone_number: Optional[str] = None
    is_active: bool = True

class UserCreate(UserBase):
    password: str

class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    role: Optional[str] = None
    department: Optional[str] = None
    vehicle_number: Optional[str] = None
    phone_number: Optional[str] = None
    is_active: Optional[bool] = None
    password: Optional[str] = None

class UserOut(UserBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True

class UserLogin(BaseModel):
    email: EmailStr
    password: str

# ----------------- ZONES & SLOTS -----------------
class ParkingZoneBase(BaseModel):
    code: str
    name: str
    description: Optional[str] = None
    category: str = "GENERAL"
    total_capacity: int = 50
    hourly_rate: float = 15.0
    color_hex: str = "#3B82F6"
    warning_threshold_pct: float = 75.0
    critical_threshold_pct: float = 90.0
    is_active: bool = True

class ParkingZoneCreate(ParkingZoneBase):
    pass

class ParkingZoneUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    total_capacity: Optional[int] = None
    hourly_rate: Optional[float] = None
    color_hex: Optional[str] = None
    warning_threshold_pct: Optional[float] = None
    critical_threshold_pct: Optional[float] = None
    is_active: Optional[bool] = None

class ParkingSlotOut(BaseModel):
    id: int
    zone_id: int
    slot_number: str
    slot_type: str
    floor_level: str
    is_occupied: bool
    is_reserved: bool
    sensor_id: Optional[str] = None
    current_plate: Optional[str] = None
    last_status_change: datetime

    class Config:
        from_attributes = True

class ParkingZoneOut(ParkingZoneBase):
    id: int
    created_at: datetime
    occupied_count: int = 0
    available_count: int = 0
    reserved_count: int = 0
    occupancy_pct: float = 0.0

    class Config:
        from_attributes = True

class ParkingSlotCreate(BaseModel):
    zone_id: int
    slot_number: str
    slot_type: str = "STANDARD"
    floor_level: str = "G"
    sensor_id: Optional[str] = None

class ParkingSlotUpdate(BaseModel):
    slot_type: Optional[str] = None
    floor_level: Optional[str] = None
    is_occupied: Optional[bool] = None
    is_reserved: Optional[bool] = None
    sensor_id: Optional[str] = None
    current_plate: Optional[str] = None

# ----------------- VEHICLE SESSIONS -----------------
class VehicleSessionBase(BaseModel):
    plate_number: str
    vehicle_type: str = "CAR"
    entry_gate: str = "North Gate A"
    zone_id: Optional[int] = None
    slot_id: Optional[int] = None
    notes: Optional[str] = None

class VehicleSessionCreate(VehicleSessionBase):
    is_simulated: bool = False

class VehicleSessionExit(BaseModel):
    exit_gate: str = "North Gate Exit"
    payment_status: str = "PAID"
    notes: Optional[str] = None

class PlateCorrectionRequest(BaseModel):
    corrected_plate: str
    reason: str

class VehicleSessionOut(BaseModel):
    id: int
    session_code: str
    plate_number: str
    vehicle_type: str
    entry_time: datetime
    exit_time: Optional[datetime] = None
    entry_gate: str
    exit_gate: Optional[str] = None
    zone_id: Optional[int] = None
    zone_name: Optional[str] = None
    slot_id: Optional[int] = None
    slot_number: Optional[str] = None
    status: str
    duration_minutes: int
    fee_amount: float
    payment_status: str
    is_simulated: bool
    notes: Optional[str] = None
    corrected_from_plate: Optional[str] = None
    fastag_rfid: Optional[str] = None

    class Config:
        from_attributes = True

# ----------------- AI DETECTION -----------------
class AIDetectionEventBase(BaseModel):
    camera_id: Optional[int] = None
    gate_name: str = "North Gate A"
    gate_type: str = "ENTRY"
    detected_plate: str
    raw_plate_ocr: Optional[str] = None
    confidence_score: float = 0.95
    vehicle_type: str = "CAR"
    bounding_box: Optional[str] = None
    image_snapshot_url: Optional[str] = None
    cropped_plate_url: Optional[str] = None
    is_simulated: bool = False
    anpr_provider: str = "opencv_anpr"

class AIDetectionEventCreate(AIDetectionEventBase):
    pass

class AIDetectionEventOut(AIDetectionEventBase):
    id: int
    timestamp: datetime
    review_status: str
    corrected_plate: Optional[str] = None
    correction_notes: Optional[str] = None
    matched_user_id: Optional[int] = None
    matched_vehicle_owner: Optional[str] = None
    reviewed_by_user_id: Optional[int] = None
    reviewed_at: Optional[datetime] = None

    class Config:
        from_attributes = True

class AIDetectionUploadResult(BaseModel):
    detected: bool
    plate_number: str
    raw_text: str
    vehicle_type: str
    confidence: float
    bounding_box: Dict[str, Any]
    is_simulated: bool
    processing_time_ms: float
    image_data_uri: Optional[str] = None
    cropped_plate_uri: Optional[str] = None

class ANPRProcessResult(BaseModel):
    event_id: int
    detected: bool
    plate_number: str
    raw_text: str
    vehicle_type: str
    confidence: float
    confidence_threshold: float
    passed_confidence_threshold: bool
    review_status: str
    gate_type: str
    gate_name: str
    camera_id: Optional[int] = None
    bounding_box: Dict[str, Any]
    plate_box: Optional[Dict[str, Any]] = None
    is_simulated: bool
    anpr_provider: str
    processing_time_ms: float
    image_data_uri: Optional[str] = None
    cropped_plate_uri: Optional[str] = None
    matched_registered_user: Optional[Dict[str, Any]] = None
    active_session_found: bool = False
    session_id: Optional[int] = None
    can_release: bool = True
    barrier_action: str = "RELEASED"
    message: str = ""

class ANPRConfigRequest(BaseModel):
    confidence_threshold: float = Field(..., ge=0.50, le=0.99)

class ANPRConfigOut(BaseModel):
    confidence_threshold: float
    supported_vehicle_types: List[str]
    default_provider: str

# ----------------- CAMERAS & HEALTH -----------------
class CameraBase(BaseModel):
    camera_code: str
    name: str
    location: str
    gate_name: Optional[str] = "North Gate A"
    zone_id: Optional[int] = None
    stream_url: Optional[str] = None
    ip_address: str = "192.168.10.11"
    status: str = "ONLINE"
    stream_status: str = "CONNECTED"  # CONNECTED, UNAVAILABLE, RECONNECTING, FAILED
    ai_processing_status: str = "ACTIVE"  # ACTIVE, IDLE, PROCESSING_FAILURE, PAUSED
    fps: int = 30
    resolution: str = "1080p (1920x1080)"
    storage_used_gb: float = 650.0
    storage_total_gb: float = 1000.0
    retention_days: int = 30
    is_simulated: bool = False

class CameraCreate(CameraBase):
    pass

class CameraUpdate(BaseModel):
    name: Optional[str] = None
    location: Optional[str] = None
    gate_name: Optional[str] = None
    zone_id: Optional[int] = None
    status: Optional[str] = None
    stream_status: Optional[str] = None
    ai_processing_status: Optional[str] = None
    fps: Optional[int] = None
    resolution: Optional[str] = None
    storage_used_gb: Optional[float] = None
    storage_total_gb: Optional[float] = None
    retention_days: Optional[int] = None
    is_simulated: Optional[bool] = None

class CameraOut(CameraBase):
    id: int
    last_heartbeat: datetime
    zone_name: Optional[str] = None
    storage_percent: Optional[float] = None
    recent_incident_count: Optional[int] = 0
    recent_detection_count: Optional[int] = 0

    class Config:
        from_attributes = True

class CameraStreamOut(BaseModel):
    camera_id: int
    camera_code: str
    name: str
    location: str
    gate_name: str
    sanitized_stream_url: str
    protocol: str
    session_token: str
    expires_at: datetime
    fps: int
    resolution: str
    stream_status: str
    ai_processing_status: str
    is_simulated: bool
    viewing_audited: bool = True

class FootageExportRequest(BaseModel):
    start_time: datetime
    end_time: datetime
    reason: str
    format: str = "MP4"

class FootageExportResponse(BaseModel):
    success: bool
    export_id: str
    camera_id: int
    camera_code: str
    start_time: datetime
    end_time: datetime
    file_size_mb: float
    retention_notice: str
    manifest_url: str
    digital_signature: str
    exported_by: str
    timestamp: datetime

class CCTVAlertOut(BaseModel):
    id: str
    camera_id: int
    camera_code: str
    camera_name: str
    gate_name: str
    alert_type: str  # CAMERA_FAILURE, UNAVAILABLE_STREAM, PROCESSING_FAILURE, STORAGE_NEARING_CAPACITY
    severity: str    # WARNING, CRITICAL
    message: str
    storage_used_pct: Optional[float] = None
    timestamp: datetime

class CameraHealthEventOut(BaseModel):
    id: int
    camera_id: int
    camera_code: Optional[str] = None
    event_type: str
    severity: str
    description: str
    timestamp: datetime
    resolved: bool

    class Config:
        from_attributes = True

# ----------------- ASSISTANCE TICKETS -----------------
class AssistanceTicketCreate(BaseModel):
    ticket_type: str  # LOST_KEY, FORGOTTEN_LOCATION, VEHICLE_NOT_FOUND, OTHER, DAMAGE_REPORT
    reporter_name: str
    reporter_phone: str
    reporter_role: str = "STUDENT"
    plate_number: Optional[str] = None
    description: Optional[str] = None
    vehicle_description: Optional[str] = None
    location_details: str
    attachment_url: Optional[str] = None
    priority: str = "MEDIUM"
    notes: Optional[str] = None

class AssistanceTicketUpdate(BaseModel):
    status: Optional[str] = None
    priority: Optional[str] = None
    assigned_officer_id: Optional[int] = None
    notes: Optional[str] = None
    resolution_summary: Optional[str] = None

class ContactOwnerRequest(BaseModel):
    channel: str = "PHONE"  # PHONE, EMAIL, SMS, IN_PERSON
    notes: str

class VehicleLocationSearchRequest(BaseModel):
    plate_number: str

class VehicleLocationSearchResult(BaseModel):
    found: bool
    plate_number: str
    last_verified_zone: Optional[str] = None
    last_verified_slot: Optional[str] = None
    entry_time: Optional[datetime] = None
    entry_gate: Optional[str] = None
    session_status: Optional[str] = None
    cctv_restricted_notice: str = "CCTV footage and physical sensor feeds are restricted to authorized security command staff per campus privacy policy. Physical keys cannot be identified or tracked by CCTV cameras."

class AssistanceTicketOut(BaseModel):
    id: int
    ticket_number: str
    ticket_type: str
    reporter_name: str
    reporter_phone: str
    reporter_role: str
    reporter_user_id: Optional[int] = None
    plate_number: Optional[str] = None
    description: Optional[str] = None
    vehicle_description: Optional[str] = None
    location_details: str
    attachment_url: Optional[str] = None
    last_verified_zone: Optional[str] = None
    last_verified_slot: Optional[str] = None
    priority: str
    status: str
    assigned_officer_id: Optional[int] = None
    assigned_officer_name: Optional[str] = None
    notes: Optional[str] = None
    resolution_summary: Optional[str] = None
    contact_log: Optional[str] = None
    created_at: datetime
    resolved_at: Optional[datetime] = None

    class Config:
        from_attributes = True

# ----------------- PRIORITY PARKING -----------------
class PriorityReservationCreate(BaseModel):
    zone_id: int
    slot_id: Optional[int] = None
    reservation_type: str = "FACULTY"  # ACCESSIBLE, EMERGENCY, FACULTY, VISITOR, GENERAL
    plate_number: str
    driver_name: str
    driver_phone: Optional[str] = None
    start_time: Optional[datetime] = None
    end_time: datetime
    reason: Optional[str] = None
    is_emergency_route: bool = False

class PriorityReservationOverrideRequest(BaseModel):
    new_slot_id: Optional[int] = None
    override_reason: str

class RestrictedSlotCheckRequest(BaseModel):
    slot_id: int
    detected_plate: str

class RestrictedSlotCheckResponse(BaseModel):
    slot_id: int
    slot_number: str
    slot_type: str
    is_restricted: bool
    is_authorized: bool
    reservation_matched: bool
    violation_detected: bool
    alert_message: Optional[str] = None

class PriorityReservationOut(BaseModel):
    id: int
    user_id: int
    user_name: Optional[str] = None
    slot_id: Optional[int] = None
    slot_number: Optional[str] = None
    zone_id: int
    zone_name: Optional[str] = None
    reservation_type: str
    plate_number: str
    driver_name: str
    driver_phone: Optional[str] = None
    start_time: datetime
    end_time: datetime
    reason: Optional[str] = None
    status: str
    is_emergency_route: bool = False
    override_reason: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True

# ----------------- OVERCROWDING ALERTS -----------------
class OvercrowdingAlertOut(BaseModel):
    id: int
    zone_id: int
    zone_name: Optional[str] = None
    alert_level: str
    current_occupancy_pct: float
    message: str
    is_active: bool
    triggered_at: datetime
    acknowledged_at: Optional[datetime] = None
    acknowledged_by: Optional[str] = None

    class Config:
        from_attributes = True

class AlertAcknowledgeRequest(BaseModel):
    acknowledged_by: str

# ----------------- DEVICE HEALTH & ISSUES -----------------
class DeviceHealthOut(BaseModel):
    id: int
    device_code: str
    device_name: str
    device_type: str
    location: str
    status: str
    battery_level: int
    last_ping: datetime
    firmware_version: str
    uptime_days: float

    class Config:
        from_attributes = True

class DeviceIssueCreate(BaseModel):
    device_type: str  # CAMERA, BOOM_BARRIER, SENSOR_ULTRASONIC, LED_DISPLAY, RFID_READER, OTHER
    camera_id: Optional[int] = None
    device_health_id: Optional[int] = None
    device_name: str
    issue_type: str  # STREAM_DOWN, CAMERA_OFFLINE, AI_PROCESSING_ERROR, BARRIER_STUCK, STORAGE_FULL, SENSOR_UNRESPONSIVE, PHYSICAL_DAMAGE, OTHER
    severity: str = "MEDIUM"  # LOW, MEDIUM, HIGH, CRITICAL
    title: str
    description: str
    location: Optional[str] = None

class DeviceIssueAcknowledge(BaseModel):
    notes: Optional[str] = None

class DeviceIssueAssign(BaseModel):
    assigned_to_user_id: int
    notes: Optional[str] = None

class DeviceIssueResolve(BaseModel):
    resolution_notes: str

class DeviceIssueOut(BaseModel):
    id: int
    ticket_number: str
    device_type: str
    camera_id: Optional[int] = None
    device_health_id: Optional[int] = None
    device_name: str
    issue_type: str
    severity: str
    title: str
    description: str
    reported_by_user_id: Optional[int] = None
    reporter_name: str
    reporter_email: Optional[str] = None
    assigned_to_user_id: Optional[int] = None
    assigned_to_name: Optional[str] = None
    status: str
    acknowledged_at: Optional[datetime] = None
    acknowledged_by: Optional[str] = None
    resolution_notes: Optional[str] = None
    resolved_at: Optional[datetime] = None
    history: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True

# ----------------- AUDIT LOGS -----------------
class AuditLogOut(BaseModel):
    id: int
    user_id: Optional[int] = None
    user_email: Optional[str] = None
    action: str
    entity_type: str
    entity_id: Optional[str] = None
    details: Optional[str] = None
    ip_address: str
    timestamp: datetime

    class Config:
        from_attributes = True

# ----------------- SYSTEM SETTINGS -----------------
class SystemSettingOut(BaseModel):
    id: int
    setting_key: str
    setting_value: str
    description: Optional[str] = None
    updated_at: datetime

    class Config:
        from_attributes = True

class SystemSettingUpdate(BaseModel):
    setting_value: str

# ----------------- SMART EXIT & FASTAG -----------------
class SmartExitValidationRequest(BaseModel):
    plate_number: str
    gate_name: str = "North Gate Exit"

class SmartExitValidationResponse(BaseModel):
    found: bool
    session_id: Optional[int] = None
    plate_number: str
    vehicle_type: Optional[str] = None
    entry_time: Optional[datetime] = None
    duration_minutes: int = 0
    calculated_fee: float = 0.0
    payment_status: str = "PENDING"
    can_exit: bool = False
    message: str
    is_fastag_authorized: bool = False

class BarrierControlRequest(BaseModel):
    gate_name: str
    action: str  # OPEN, CLOSE, EMERGENCY_HOLD
    reason: Optional[str] = None

# ----------------- DASHBOARD & ANALYTICS -----------------
class DashboardSummaryOut(BaseModel):
    total_capacity: int
    total_occupied: int
    total_available: int
    occupancy_pct: float
    active_sessions_count: int
    today_total_entries: int
    today_total_exits: int
    active_alerts_count: int
    open_tickets_count: int
    online_cameras_count: int
    total_cameras_count: int
    simulation_mode: bool
    zone_breakdown: List[Dict[str, Any]]
    recent_activity: List[Dict[str, Any]]
    hourly_traffic: List[Dict[str, Any]]

# ----------------- AI TRAFFIC & EXIT SEQUENCING -----------------
class RouteConditionOut(BaseModel):
    id: int
    route_name: str
    zone_code: str
    target_gate: str
    capacity_vehicles_per_min: int
    is_lane_blocked: bool
    block_reason: Optional[str] = None
    pedestrian_crossing_active: bool
    pedestrian_volume: str
    safety_score: float
    updated_at: datetime

    class Config:
        from_attributes = True

class RouteConditionUpdate(BaseModel):
    is_lane_blocked: Optional[bool] = None
    block_reason: Optional[str] = None
    pedestrian_crossing_active: Optional[bool] = None
    pedestrian_volume: Optional[str] = None
    capacity_vehicles_per_min: Optional[int] = None

class CollegeTimetableOut(BaseModel):
    id: int
    department_or_batch: str
    dismissal_time: str
    day_type: str
    expected_exit_volume: int
    primary_zone_code: str
    is_active: bool
    notes: Optional[str] = None

    class Config:
        from_attributes = True

class InitiateExitPlanRequest(BaseModel):
    planned_clearing_time: Optional[datetime] = None
    timetable_event: str = "Standard Campus Departure"
    notes: Optional[str] = None

class OverrideExitPlanRequest(BaseModel):
    modified_phases: List[Dict[str, Any]]
    override_reason: str

class ExitSequencePlanOut(BaseModel):
    id: int
    plan_code: str
    created_at: datetime
    planned_clearing_time: datetime
    actual_clearing_time: Optional[datetime] = None
    status: str
    timetable_event: str
    total_vehicles_at_initiation: int
    vehicles_remaining: int
    peak_queue_recorded: int
    phases: List[Dict[str, Any]]
    reasoning_summary: Optional[str] = None
    safety_status: str
    approved_by_name: Optional[str] = None
    approved_at: Optional[datetime] = None
    overridden_by_name: Optional[str] = None
    overridden_at: Optional[datetime] = None
    override_reason: Optional[str] = None
    notes: Optional[str] = None

class EndOfDayReportOut(BaseModel):
    report_title: str
    plan_code: str
    timetable_event: str
    generated_at: str
    planned_clearing_time: str
    actual_clearing_time: str
    clearing_delay_minutes: int
    efficiency_rating: str
    total_vehicles_at_start: int
    vehicles_cleared_safely: int
    vehicles_remaining_inside: int
    peak_gate_queue_recorded: int
    safety_status: str
    approved_by: str
    override_occurred: bool
    override_details: Optional[Dict[str, Any]] = None
    exit_sequence_phases: List[Dict[str, Any]]
    overstay_vehicles_sweep_list: List[Dict[str, Any]]
    audit_trail: List[Dict[str, Any]]
