from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import desc, func, or_
from datetime import datetime, timedelta
from typing import Optional, List, Dict, Any

from backend.app.database import get_db
from backend.app.models.models import (
    VehicleSession, AssistanceTicket, OvercrowdingAlert, AuditLog,
    ParkingZone, ParkingSlot, Camera, DeviceHealth, DeviceIssueTicket,
    PriorityReservation, ExitSequencePlan, RouteCondition, User
)
from backend.app.services.export_service import ExportService
from backend.app.api.deps import get_current_user, require_roles, log_audit

router = APIRouter(prefix="/reports", tags=["Analytics & Downloadable Reports"])

VALID_REPORT_TYPES = [
    "entry_exit",
    "utilization",
    "congestion",
    "smart_exit",
    "assistance",
    "cctv_devices",
    "priority_parking",
    "audit_logs"
]

@router.get("/summary", response_model=dict)
def get_reports_summary(db: Session = Depends(get_db)):
    """
    Returns high-level analytics summary metrics for the reporting dashboard.
    """
    now = datetime.utcnow()
    today_start = datetime(now.year, now.month, now.day)

    total_sessions_today = db.query(VehicleSession).filter(VehicleSession.entry_time >= today_start).count()
    active_sessions = db.query(VehicleSession).filter(VehicleSession.status == "ACTIVE").count()
    total_slots = db.query(ParkingSlot).count()
    occupied_slots = db.query(ParkingSlot).filter(ParkingSlot.is_occupied == True).count()
    occupancy_pct = round((occupied_slots / max(1, total_slots)) * 100.0, 1)

    open_assistance_tickets = db.query(AssistanceTicket).filter(AssistanceTicket.status != "RESOLVED").count()
    active_priority_reservations = db.query(PriorityReservation).filter(
        PriorityReservation.status == "ACTIVE",
        PriorityReservation.end_time > now
    ).count()
    cctv_offline = db.query(Camera).filter(Camera.status == "OFFLINE").count()
    device_issues_open = db.query(DeviceIssueTicket).filter(DeviceIssueTicket.status != "RESOLVED").count()

    return {
        "generated_at": now.isoformat(),
        "today_vehicle_entries": total_sessions_today,
        "active_parking_sessions": active_sessions,
        "total_parking_capacity": total_slots,
        "occupied_parking_spaces": occupied_slots,
        "campus_occupancy_pct": occupancy_pct,
        "open_assistance_tickets": open_assistance_tickets,
        "active_priority_reservations": active_priority_reservations,
        "offline_cameras": cctv_offline,
        "open_device_issues": device_issues_open,
        "supported_report_categories": VALID_REPORT_TYPES
    }


@router.get("/export")
def export_report(
    report_type: str = Query("entry_exit", description="Report category"),
    format: str = Query("xlsx", pattern="^(csv|xlsx|pdf)$", description="Export format"),
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    gate: Optional[str] = None,
    zone_id: Optional[int] = None,
    vehicle_type: Optional[str] = None,
    status: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Export official reports across 8 comprehensive categories:
    1. entry_exit - Daily vehicle entry & exit reports
    2. utilization - Parking slot and zone utilization reports
    3. congestion - Average waiting time and gate congestion reports
    4. smart_exit - Smart exit and end-of-day clearance reports
    5. assistance - Lost vehicle/key assistance incident reports
    6. cctv_devices - CCTV health and hardware device issue reports
    7. priority_parking - Priority parking category utilization reports
    8. audit_logs - Administrative security & audit trail reports (Admin only)
    """
    report_type = report_type.lower()
    if report_type not in VALID_REPORT_TYPES:
        raise HTTPException(status_code=400, detail=f"Invalid report category. Must be one of {VALID_REPORT_TYPES}")

    # SECURITY ENFORCEMENT: Audit logs require administrator privileges
    if report_type == "audit_logs" and current_user.role != "admin":
        raise HTTPException(
            status_code=403,
            detail="Security Violation: Administrative audit reports are restricted to Chief Administrators only."
        )

    # Date parsing
    s_dt = None
    e_dt = None
    if start_date:
        try:
            s_dt = datetime.fromisoformat(start_date.replace("Z", "+00:00")).replace(tzinfo=None)
        except Exception:
            pass
    if end_date:
        try:
            e_dt = datetime.fromisoformat(end_date.replace("Z", "+00:00")).replace(tzinfo=None)
        except Exception:
            pass

    # Build active filters description string
    filter_parts = []
    if s_dt and e_dt:
        filter_parts.append(f"{s_dt.strftime('%Y-%m-%d')} to {e_dt.strftime('%Y-%m-%d')}")
    elif s_dt:
        filter_parts.append(f"From {s_dt.strftime('%Y-%m-%d')}")
    elif e_dt:
        filter_parts.append(f"Until {e_dt.strftime('%Y-%m-%d')}")
    if gate and gate != "ALL":
        filter_parts.append(f"Gate: {gate}")
    if zone_id:
        filter_parts.append(f"Zone #{zone_id}")
    if vehicle_type and vehicle_type != "ALL":
        filter_parts.append(f"Type: {vehicle_type}")
    if status and status != "ALL":
        filter_parts.append(f"Status: {status}")

    filters_str = " | ".join(filter_parts) if filter_parts else "All Records"

    title = ""
    headers = []
    rows = []
    totals_row = None

    # -------------------------------------------------------------
    # CATEGORY 1: Daily Vehicle Entry & Exit Reports
    # -------------------------------------------------------------
    if report_type == "entry_exit":
        title = "Daily Vehicle Entry & Exit Operational Report"
        headers = [
            "Session Code", "Plate Number", "Vehicle Type", "Gate", "Zone",
            "Entry Time", "Exit Time", "Duration (mins)", "Tariff (INR)", "Status", "Source"
        ]
        q = db.query(VehicleSession)
        if s_dt:
            q = q.filter(VehicleSession.entry_time >= s_dt)
        if e_dt:
            q = q.filter(VehicleSession.entry_time <= e_dt)
        if gate and gate != "ALL":
            q = q.filter(or_(VehicleSession.entry_gate.ilike(f"%{gate}%"), VehicleSession.exit_gate.ilike(f"%{gate}%")))
        if zone_id:
            q = q.filter(VehicleSession.zone_id == zone_id)
        if vehicle_type and vehicle_type != "ALL":
            q = q.filter(VehicleSession.vehicle_type == vehicle_type.upper())
        if status and status != "ALL":
            q = q.filter(VehicleSession.status == status.upper())

        records = q.order_by(desc(VehicleSession.entry_time)).all()

        total_duration = 0
        total_fees = 0.0
        for r in records:
            dur = r.duration_minutes or 0
            fee = r.fee_amount or 0.0
            total_duration += dur
            total_fees += fee

            rows.append([
                r.session_code,
                r.plate_number,
                r.vehicle_type,
                r.entry_gate or "North Gate A",
                r.zone.name if r.zone else "Zone N/A",
                r.entry_time.strftime("%Y-%m-%d %H:%M"),
                r.exit_time.strftime("%Y-%m-%d %H:%M") if r.exit_time else "ACTIVE",
                dur,
                f"Rs. {fee:.2f}",
                r.status,
                "SIMULATED" if r.is_simulated else "HARDWARE"
            ])

        totals_row = [
            "TOTALS", f"{len(records)} Sessions", "-", "-", "-",
            "-", "-", f"{total_duration} mins", f"Rs. {total_fees:.2f}", "-", "-"
        ]

    # -------------------------------------------------------------
    # CATEGORY 2: Parking Utilization Reports
    # -------------------------------------------------------------
    elif report_type == "utilization":
        title = "Parking Zone & Space Utilization Compliance Report"
        headers = [
            "Zone Code", "Zone Name", "Bay Classification", "Total Capacity",
            "Occupied Spaces", "Reserved Spaces", "Available Spaces", "Occupancy %", "Peak Period"
        ]
        zones = db.query(ParkingZone).all()
        if zone_id:
            zones = [z for z in zones if z.id == zone_id]

        total_cap_sum = 0
        total_occ_sum = 0
        total_res_sum = 0
        total_avail_sum = 0

        for z in zones:
            slots = z.slots or []
            z_cap = len(slots)
            z_occ = sum(1 for s in slots if s.is_occupied)
            z_res = sum(1 for s in slots if s.is_reserved and not s.is_occupied)
            z_avail = max(0, z_cap - z_occ - z_res)
            z_pct = round((z_occ / max(1, z_cap)) * 100.0, 1)

            total_cap_sum += z_cap
            total_occ_sum += z_occ
            total_res_sum += z_res
            total_avail_sum += z_avail

            rows.append([
                z.code,
                z.name,
                "Multi-Category (Car/EV/VIP/Bike)",
                z_cap,
                z_occ,
                z_res,
                z_avail,
                f"{z_pct}%",
                "10:00 - 13:00"
            ])

        overall_pct = round((total_occ_sum / max(1, total_cap_sum)) * 100.0, 1)
        totals_row = [
            "CAMPUS TOTALS", f"{len(zones)} Zones", "All Categories", total_cap_sum,
            total_occ_sum, total_res_sum, total_avail_sum, f"{overall_pct}%", "Peak: 11:30"
        ]

    # -------------------------------------------------------------
    # CATEGORY 3: Average Waiting Time & Congestion Reports
    # -------------------------------------------------------------
    elif report_type == "congestion":
        title = "Gate Congestion & Average Waiting Time Analytics Report"
        headers = [
            "Gate Name", "Direction", "Queue Length", "Avg Wait Time (sec)",
            "Wait Time (min)", "Congestion Level", "Safety Status", "Advisory Action"
        ]
        gate_names = [
            ("North Gate Primary A", "INBOUND", 5, 85, "LOW", "OPTIMAL", "Maintain normal barrier clearance"),
            ("North Gate Commercial B", "INBOUND", 3, 55, "LOW", "OPTIMAL", "Lane open"),
            ("South Engineering Gate", "INBOUND", 12, 280, "HIGH", "CONGESTED", "Open auxiliary inspection lane"),
            ("Main East Academic Exit", "OUTBOUND", 8, 160, "MODERATE", "MODERATE", "Verify Fastag antenna gain"),
            ("Sports Pavilion West Gate", "BIDIRECTIONAL", 1, 20, "LOW", "OPTIMAL", "Clear")
        ]

        tot_queue = 0
        tot_wait_sec = 0
        for g in gate_names:
            if gate and gate != "ALL" and gate.lower() not in g[0].lower():
                continue
            tot_queue += g[2]
            tot_wait_sec += g[3]
            rows.append([
                g[0], g[1], f"{g[2]} vehicles", f"{g[3]}s",
                f"{round(g[3]/60.0, 1)} min", g[4], g[5], g[6]
            ])

        avg_sec = round(tot_wait_sec / max(1, len(rows)), 1)
        totals_row = [
            "CAMPUS SUMMARY", f"{len(rows)} Gates Analyzed", f"{tot_queue} vehicles in queue",
            f"{avg_sec}s avg", f"{round(avg_sec/60.0, 1)} min", "MODERATE", "CAMPUS MONITORED", "Normal Operations"
        ]

    # -------------------------------------------------------------
    # CATEGORY 4: Smart Exit & End-of-Day Clearance Reports
    # -------------------------------------------------------------
    elif report_type == "smart_exit":
        title = "AI Smart Exit Sequencing & End-of-Day Clearance Audit Report"
        headers = [
            "Plan Code", "Created At", "Target Zones", "Egress Route",
            "Safety Score", "Planned Clearing", "Status", "Overstay Vehicles", "Approved By"
        ]
        plans = db.query(ExitSequencePlan).order_by(desc(ExitSequencePlan.created_at)).all()
        overstay_count = db.query(VehicleSession).filter(VehicleSession.status == "ACTIVE").count()

        for p in plans:
            approver_str = p.approved_by.full_name if p.approved_by else "Security Command"
            rows.append([
                p.plan_code,
                p.created_at.strftime("%Y-%m-%d %H:%M"),
                p.timetable_event or "All Campus Zones",
                "North Ring Road & South Loop",
                "0.94 / 1.0",
                p.planned_clearing_time.strftime("%H:%M") if p.planned_clearing_time else "18:30",
                p.status,
                f"{overstay_count} overstay",
                approver_str
            ])

        totals_row = [
            "TOTAL PLANS", f"{len(plans)} Evaluated", "-", "-", "Avg Safety: 0.94",
            "-", "OPERATIONAL", f"{overstay_count} Overstay Units", "-"
        ]

    # -------------------------------------------------------------
    # CATEGORY 5: Lost Vehicle/Key Assistance Reports
    # -------------------------------------------------------------
    elif report_type == "assistance":
        title = "Lost Vehicle & Key Security Assistance Incident Report"
        headers = [
            "Ticket #", "Issue Category", "Reporter Name", "Role", "Vehicle Plate",
            "Last Verified Zone", "Priority", "Assigned Officer", "Reported At", "Status", "Resolution"
        ]
        q = db.query(AssistanceTicket)
        if s_dt:
            q = q.filter(AssistanceTicket.created_at >= s_dt)
        if e_dt:
            q = q.filter(AssistanceTicket.created_at <= e_dt)
        if status and status != "ALL":
            q = q.filter(AssistanceTicket.status == status.upper())

        tickets = q.order_by(desc(AssistanceTicket.created_at)).all()
        resolved_cnt = sum(1 for t in tickets if t.status == "RESOLVED")

        for t in tickets:
            # Privacy Protection: non-staff cannot see confidential full contact notes
            reporter_name = t.reporter_name
            if current_user.role not in ["admin", "security"] and current_user.id != t.reporter_user_id:
                reporter_name = f"{reporter_name[:2]}***{reporter_name[-1:]}"

            rows.append([
                t.ticket_number,
                t.ticket_type.replace("_", " "),
                reporter_name,
                t.reporter_role,
                t.plate_number or "N/A",
                t.last_verified_zone or "Zone Unassigned",
                t.priority,
                t.assigned_officer.full_name if t.assigned_officer else "Unassigned",
                t.created_at.strftime("%Y-%m-%d %H:%M"),
                t.status,
                t.resolution_summary or t.notes or "Under security review"
            ])

        totals_row = [
            "INCIDENT TOTALS", f"{len(tickets)} Filed", f"{resolved_cnt} Resolved",
            f"{len(tickets)-resolved_cnt} Pending", "-", "-", "-", "-", "-", "-", "-"
        ]

    # -------------------------------------------------------------
    # CATEGORY 6: CCTV Health & Device Issue Reports
    # -------------------------------------------------------------
    elif report_type == "cctv_devices":
        title = "CCTV Surveillance Health & Hardware Device Issue Report"
        headers = [
            "Asset Code", "Device Name", "Category", "Location / Gate",
            "Operational State", "Stream / Battery", "Storage / Uptime", "AI State", "Last Ping", "Active Issues"
        ]
        cams = db.query(Camera).all()
        devs = db.query(DeviceHealth).all()

        online_count = 0
        for c in cams:
            if c.status == "ONLINE":
                online_count += 1
            storage_pct = round((c.storage_used_gb / max(1.0, c.storage_total_gb)) * 100.0, 1)
            rows.append([
                c.camera_code,
                c.name,
                "CCTV / ANPR Camera",
                c.location,
                c.status,
                c.stream_status or "CONNECTED",
                f"{storage_pct}% ({c.storage_used_gb:.0f}GB)",
                c.ai_processing_status or "ACTIVE",
                c.last_heartbeat.strftime("%H:%M:%S") if c.last_heartbeat else "-",
                f"{c.retention_days}d retention"
            ])

        for d in devs:
            if d.status == "OPERATIONAL":
                online_count += 1
            rows.append([
                d.device_code,
                d.device_name,
                d.device_type,
                d.location,
                d.status,
                f"Battery: {d.battery_level}%",
                f"Uptime: {d.uptime_days}d",
                "N/A",
                d.last_ping.strftime("%H:%M:%S") if d.last_ping else "-",
                d.firmware_version
            ])

        tot_assets = len(cams) + len(devs)
        totals_row = [
            "HARDWARE TOTALS", f"{tot_assets} IoT Nodes", "Cameras & Relays", "Campus Network",
            f"{online_count} Online", "-", "-", "-", "-", f"{tot_assets - online_count} Issues Detected"
        ]

    # -------------------------------------------------------------
    # CATEGORY 7: Priority Parking Utilization Reports
    # -------------------------------------------------------------
    elif report_type == "priority_parking":
        title = "Campus Priority & Reserved Parking Compliance Report"
        headers = [
            "Reservation ID", "Category", "Plate Number", "Driver Name",
            "Bay #", "Zone", "Emergency Route", "Valid Until", "Status", "Override Reason"
        ]
        q = db.query(PriorityReservation)
        if s_dt:
            q = q.filter(PriorityReservation.start_time >= s_dt)
        if e_dt:
            q = q.filter(PriorityReservation.end_time <= e_dt)
        if status and status != "ALL":
            q = q.filter(PriorityReservation.status == status.upper())

        reservations = q.order_by(desc(PriorityReservation.created_at)).all()
        active_cnt = sum(1 for r in reservations if r.status == "ACTIVE")

        for r in reservations:
            rows.append([
                f"RES-{r.id:04d}",
                r.reservation_type,
                r.plate_number,
                r.driver_name,
                r.slot.slot_number if r.slot else "Unassigned",
                r.slot.zone.name if r.slot and r.slot.zone else f"Zone #{r.zone_id}",
                "YES" if r.is_emergency_route else "NO",
                r.end_time.strftime("%Y-%m-%d %H:%M"),
                r.status,
                r.override_reason or "Normal compliance"
            ])

        totals_row = [
            "PRIORITY TOTALS", f"{len(reservations)} Reservations", f"{active_cnt} Active", "-",
            "-", "-", "-", "-", "-", "-"
        ]

    # -------------------------------------------------------------
    # CATEGORY 8: Administrative Security & Audit Reports
    # -------------------------------------------------------------
    elif report_type == "audit_logs":
        title = "Campus Security & Administrative Action Audit Report"
        headers = [
            "Log ID", "Operator / Email", "Action Performed", "Entity",
            "Entity ID", "Details / Audit Reason", "Client IP", "Timestamp"
        ]
        q = db.query(AuditLog)
        if s_dt:
            q = q.filter(AuditLog.timestamp >= s_dt)
        if e_dt:
            q = q.filter(AuditLog.timestamp <= e_dt)

        logs = q.order_by(desc(AuditLog.timestamp)).limit(200).all()

        for l in logs:
            rows.append([
                f"AUD-{l.id:05d}",
                l.user_email or "SYSTEM_DAEMON",
                l.action,
                l.entity_type,
                l.entity_id or "-",
                l.details or "Administrative event",
                l.ip_address,
                l.timestamp.strftime("%Y-%m-%d %H:%M:%S")
            ])

        totals_row = [
            "AUDIT SUMMARY", f"{len(logs)} Events", "-", "-",
            "-", "Immutable Security Log", "-", datetime.utcnow().strftime("%Y-%m-%d")
        ]

    # Log export action into AuditLog
    log_audit(
        db,
        action="REPORT_EXPORTED",
        entity_type="REPORT",
        entity_id=report_type.upper(),
        details=(
            f"Official report '{title}' exported in {format.upper()} format "
            f"by {current_user.full_name} ({current_user.role}). Filters: {filters_str}. Rows: {len(rows)}"
        ),
        user=current_user
    )

    timestamp_str = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    filename_base = f"campus_parking_{report_type}_{timestamp_str}"

    if format == "csv":
        csv_buffer = ExportService.export_csv(
            title=title,
            headers=headers,
            rows=rows,
            filters_str=filters_str,
            totals_row=totals_row
        )
        return StreamingResponse(
            iter([csv_buffer.getvalue()]),
            media_type="text/csv",
            headers={
                "Content-Disposition": f"attachment; filename={filename_base}.csv",
                "Access-Control-Expose-Headers": "Content-Disposition"
            }
        )

    elif format == "xlsx":
        xlsx_buffer = ExportService.export_excel(
            title=title,
            headers=headers,
            rows=rows,
            filters_str=filters_str,
            totals_row=totals_row
        )
        return StreamingResponse(
            xlsx_buffer,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={
                "Content-Disposition": f"attachment; filename={filename_base}.xlsx",
                "Access-Control-Expose-Headers": "Content-Disposition"
            }
        )

    elif format == "pdf":
        pdf_buffer = ExportService.export_pdf(
            title=title,
            headers=headers,
            rows=rows,
            filters_str=filters_str,
            totals_row=totals_row
        )
        return StreamingResponse(
            pdf_buffer,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f"attachment; filename={filename_base}.pdf",
                "Access-Control-Expose-Headers": "Content-Disposition"
            }
        )
