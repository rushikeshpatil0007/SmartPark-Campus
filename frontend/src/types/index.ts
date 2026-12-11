export type UserRole = 'admin' | 'security' | 'faculty' | 'student';

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  department?: string;
  vehicle_number?: string;
  phone_number?: string;
  is_active: boolean;
  created_at?: string;
}

export interface ParkingZone {
  id: number;
  code: string;
  name: string;
  description?: string;
  category: 'GENERAL' | 'FACULTY_VIP' | 'STUDENT' | 'EV_CHARGING' | 'HANDICAP';
  total_capacity: number;
  hourly_rate: number;
  color_hex: string;
  warning_threshold_pct: number;
  critical_threshold_pct: number;
  is_active: boolean;
  occupied_count: number;
  available_count: number;
  reserved_count: number;
  occupancy_pct: number;
}

export interface ParkingSlot {
  id: number;
  zone_id: number;
  slot_number: string;
  slot_type: 'STANDARD' | 'EV' | 'HANDICAP' | 'VIP' | 'MOTORCYCLE';
  floor_level: string;
  is_occupied: boolean;
  is_reserved: boolean;
  sensor_id?: string;
  current_plate?: string;
  last_status_change: string;
}

export interface VehicleSession {
  id: number;
  session_code: string;
  plate_number: string;
  vehicle_type: string;
  entry_time: string;
  exit_time?: string;
  entry_gate: string;
  exit_gate?: string;
  zone_id?: number;
  zone_name?: string;
  slot_id?: number;
  slot_number?: string;
  status: 'ACTIVE' | 'COMPLETED' | 'DISPUTED' | 'FLAGGED';
  duration_minutes: number;
  fee_amount: number;
  payment_status: 'PENDING' | 'PAID' | 'EXEMPT';
  is_simulated: boolean;
  notes?: string;
  corrected_from_plate?: string;
  fastag_rfid?: string;
}

export interface AIDetectionEvent {
  id: number;
  timestamp: string;
  camera_id?: number;
  gate_name: string;
  gate_type?: 'ENTRY' | 'EXIT';
  detected_plate: string;
  raw_plate_ocr?: string;
  confidence_score: number;
  vehicle_type: string;
  bounding_box?: string;
  image_snapshot_url?: string;
  cropped_plate_url?: string;
  is_simulated: boolean;
  anpr_provider?: string;
  review_status: 'VERIFIED' | 'CORRECTED' | 'PENDING_VERIFICATION' | 'REJECTED';
  corrected_plate?: string;
  correction_notes?: string;
  matched_user_id?: number;
  matched_vehicle_owner?: string;
  reviewed_by_user_id?: number;
  reviewed_at?: string;
}

export interface Camera {
  id: number;
  camera_code: string;
  name: string;
  location: string;
  gate_name?: string;
  zone_id?: number;
  zone_name?: string;
  stream_url?: string;
  ip_address: string;
  status: 'ONLINE' | 'OFFLINE' | 'DEGRADED' | 'MAINTENANCE';
  stream_status: 'CONNECTED' | 'UNAVAILABLE' | 'RECONNECTING' | 'FAILED' | string;
  ai_processing_status: 'ACTIVE' | 'IDLE' | 'PROCESSING_FAILURE' | 'PAUSED' | string;
  fps: number;
  resolution: string;
  last_heartbeat: string;
  storage_used_gb: number;
  storage_total_gb: number;
  retention_days: number;
  storage_percent?: number;
  recent_incident_count?: number;
  recent_detection_count?: number;
  is_simulated: boolean;
}

export interface CCTVAlert {
  id: string;
  camera_id: number;
  camera_code: string;
  camera_name: string;
  gate_name: string;
  alert_type: 'CAMERA_FAILURE' | 'UNAVAILABLE_STREAM' | 'PROCESSING_FAILURE' | 'STORAGE_NEARING_CAPACITY' | string;
  severity: 'WARNING' | 'CRITICAL';
  message: string;
  storage_used_pct?: number;
  timestamp: string;
}

export interface CameraStreamInfo {
  camera_id: number;
  camera_code: string;
  name: string;
  location: string;
  gate_name: string;
  sanitized_stream_url: string;
  protocol: string;
  session_token: string;
  expires_at: string;
  fps: number;
  resolution: string;
  stream_status: string;
  ai_processing_status: string;
  is_simulated: boolean;
  viewing_audited: boolean;
}

export interface DeviceIssueTicket {
  id: number;
  ticket_number: string;
  device_type: 'CAMERA' | 'BOOM_BARRIER' | 'SENSOR_ULTRASONIC' | 'LED_DISPLAY' | 'RFID_READER' | 'OTHER' | string;
  camera_id?: number;
  device_health_id?: number;
  device_name: string;
  issue_type: 'STREAM_DOWN' | 'CAMERA_OFFLINE' | 'AI_PROCESSING_ERROR' | 'BARRIER_STUCK' | 'STORAGE_FULL' | 'SENSOR_UNRESPONSIVE' | 'PHYSICAL_DAMAGE' | 'OTHER' | string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  title: string;
  description: string;
  reported_by_user_id?: number;
  reporter_name: string;
  reporter_email?: string;
  assigned_to_user_id?: number;
  assigned_to_name?: string;
  status: 'REPORTED' | 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  acknowledged_at?: string;
  acknowledged_by?: string;
  resolution_notes?: string;
  resolved_at?: string;
  history?: string;
  created_at: string;
}

export interface DeviceIssueTimelineItem {
  action: string;
  timestamp: string;
  actor: string;
  role: string;
  notes: string;
}

export interface CameraHealthEvent {
  id: number;
  camera_id: number;
  camera_code?: string;
  event_type: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  description: string;
  timestamp: string;
  resolved: boolean;
}

export interface AssistanceTicket {
  id: number;
  ticket_number: string;
  ticket_type: 'LOST_KEY' | 'FORGOTTEN_LOCATION' | 'VEHICLE_NOT_FOUND' | 'OTHER' | 'DAMAGE_REPORT' | string;
  reporter_name: string;
  reporter_phone: string;
  reporter_role: string;
  reporter_user_id?: number;
  plate_number?: string;
  description?: string;
  vehicle_description?: string;
  location_details: string;
  attachment_url?: string;
  last_verified_zone?: string;
  last_verified_slot?: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CANCELLED';
  assigned_officer_id?: number;
  assigned_officer_name?: string;
  notes?: string;
  resolution_summary?: string;
  contact_log?: string;
  created_at: string;
  resolved_at?: string;
}

export interface PriorityReservation {
  id: number;
  user_id: number;
  user_name?: string;
  slot_id?: number;
  slot_number?: string;
  zone_id: number;
  zone_name?: string;
  reservation_type: 'ACCESSIBLE' | 'EMERGENCY' | 'FACULTY' | 'VISITOR' | 'GENERAL' | string;
  plate_number: string;
  driver_name: string;
  driver_phone?: string;
  start_time: string;
  end_time: string;
  reason?: string;
  status: 'ACTIVE' | 'EXPIRED' | 'CANCELLED';
  is_emergency_route?: boolean;
  override_reason?: string;
  created_at: string;
}

export interface OvercrowdingAlert {
  id: number;
  zone_id: number;
  zone_name?: string;
  alert_level: 'WARNING' | 'CRITICAL' | 'EMERGENCY';
  current_occupancy_pct: number;
  message: string;
  is_active: boolean;
  triggered_at: string;
  acknowledged_at?: string;
  acknowledged_by?: string;
}

export interface DeviceHealth {
  id: number;
  device_code: string;
  device_name: string;
  device_type: 'BOOM_BARRIER' | 'SENSOR_ULTRASONIC' | 'LED_DISPLAY' | 'RFID_READER' | 'ANPR_CAMERA';
  location: string;
  status: 'OPERATIONAL' | 'WARNING' | 'FAULT' | 'OFFLINE';
  battery_level: number;
  last_ping: string;
  firmware_version: string;
  uptime_days: number;
}

export interface AuditLog {
  id: number;
  user_id?: number;
  user_email?: string;
  action: string;
  entity_type: string;
  entity_id?: string;
  details?: string;
  ip_address: string;
  timestamp: string;
}

export interface SystemSetting {
  id: number;
  setting_key: string;
  setting_value: string;
  description?: string;
  updated_at: string;
}

export interface SpaceMetrics {
  capacity: number;
  occupied: number;
  available: number;
  occupancy_pct: number;
}

export interface GateCongestionInfo {
  name: string;
  flow_rate_cars_per_hour: number;
  queue_length: number;
  avg_wait_sec: number;
  status: 'SMOOTH' | 'MODERATE' | 'CONGESTED';
  speed_kmh?: number;
}

export interface PeakHourInfo {
  period: string;
  label: string;
  traffic_index: number;
  hourly_rate_vehicles: number;
  status: 'SMOOTH' | 'MODERATE' | 'HIGH';
}

export interface DashboardSummary {
  filters_applied: {
    date_range: string;
    period_start: string;
    period_end: string;
    vehicle_type?: string;
    zone_id?: number;
  };
  spaces: {
    total: SpaceMetrics;
    cars: SpaceMetrics;
    bikes: SpaceMetrics;
  };
  vehicles_inside_campus: number;
  inside_breakdown: {
    cars: number;
    bikes: number;
    evs: number;
  };
  today_stats: {
    entries: number;
    exits: number;
    period_entries: number;
    period_exits: number;
  };
  gate_congestion: {
    avg_wait_sec: number;
    gates: GateCongestionInfo[];
  };
  zone_breakdown: {
    id: number;
    code: string;
    name: string;
    category: string;
    total_capacity: number;
    occupied_count: number;
    available_count: number;
    reserved_count: number;
    occupancy_pct: number;
    color_hex: string;
    warning_threshold_pct?: number;
    critical_threshold_pct?: number;
    status: 'NORMAL' | 'WARNING' | 'CRITICAL';
  }[];
  hourly_trend: {
    time: string;
    entries: number;
    exits: number;
  }[];
  peak_hours: PeakHourInfo[];
  security: {
    active_tickets_count: number;
    tickets_preview: {
      id: number;
      ticket_number: string;
      ticket_type: string;
      reporter_name: string;
      reporter_phone: string;
      priority: string;
      status: string;
      location_details: string;
      plate_number?: string;
      created_at: string;
    }[];
    active_alerts_count: number;
    alerts_preview: {
      id: number;
      zone_id: number;
      zone_name: string;
      alert_level: string;
      current_occupancy_pct: number;
      message: string;
      triggered_at: string;
    }[];
  };
  cameras: {
    total: number;
    online: number;
    degraded: number;
    offline: number;
  };
  recent_detections: {
    id: number;
    plate_number: string;
    vehicle_type: string;
    gate: string;
    confidence_score: number;
    timestamp: string;
    is_simulated: boolean;
    review_status: string;
    image_snapshot_url?: string;
  }[];
  simulation_mode: boolean;
  timestamp: string;
}
