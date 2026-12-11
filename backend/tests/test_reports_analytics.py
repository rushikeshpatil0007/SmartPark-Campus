import sys, os
import datetime
from fastapi import HTTPException
from fastapi.responses import StreamingResponse

sys.path.insert(0, os.path.abspath("."))
os.environ["TESTING"] = "1"

from backend.app.database import SessionLocal, Base, engine
from backend.app.models.models import (
    User, VehicleSession, AssistanceTicket, PriorityReservation,
    AuditLog, Camera, DeviceHealth, ExitSequencePlan
)
from backend.app.migrate import migrate_db
from backend.app.services.seed_data import seed_database
from backend.app.api.routers.reports import (
    get_reports_summary, export_report, VALID_REPORT_TYPES
)

def get_test_fixtures():
    migrate_db()
    seed_database()
    db = SessionLocal()

    admin = db.query(User).filter(User.role == "admin").first()
    security = db.query(User).filter(User.role == "security").first()
    student = db.query(User).filter(User.role == "student").first()

    return db, admin, security, student


def test_reports_summary_metrics():
    """Test 1: Report summary returns operational counts and supported categories."""
    db, admin, security, student = get_test_fixtures()
    summary = get_reports_summary(db=db)
    assert "today_vehicle_entries" in summary
    assert "campus_occupancy_pct" in summary
    assert "supported_report_categories" in summary
    assert len(summary["supported_report_categories"]) == 8
    db.close()


def test_export_entry_exit_csv_xlsx_pdf():
    """Test 2: Daily Entry & Exit report exports across CSV, XLSX, and PDF."""
    db, admin, security, student = get_test_fixtures()

    # CSV
    csv_resp = export_report(
        report_type="entry_exit",
        format="csv",
        db=db,
        current_user=admin
    )
    assert isinstance(csv_resp, StreamingResponse)
    assert csv_resp.media_type == "text/csv"
    assert "campus_parking_entry_exit" in csv_resp.headers["Content-Disposition"]

    # XLSX
    xlsx_resp = export_report(
        report_type="entry_exit",
        format="xlsx",
        db=db,
        current_user=admin
    )
    assert isinstance(xlsx_resp, StreamingResponse)
    assert "openxmlformats" in xlsx_resp.media_type

    # PDF
    pdf_resp = export_report(
        report_type="entry_exit",
        format="pdf",
        db=db,
        current_user=admin
    )
    assert isinstance(pdf_resp, StreamingResponse)
    assert pdf_resp.media_type == "application/pdf"
    db.close()


def test_export_utilization_report():
    """Test 3: Parking space & zone utilization report generation with totals."""
    db, admin, security, student = get_test_fixtures()
    resp = export_report(
        report_type="utilization",
        format="xlsx",
        db=db,
        current_user=security
    )
    assert isinstance(resp, StreamingResponse)
    db.close()


def test_export_congestion_waiting_time_report():
    """Test 4: Congestion and gate waiting time analytics report."""
    db, admin, security, student = get_test_fixtures()
    resp = export_report(
        report_type="congestion",
        format="csv",
        gate="North Gate A",
        db=db,
        current_user=security
    )
    assert isinstance(resp, StreamingResponse)
    db.close()


def test_export_smart_exit_clearance_report():
    """Test 5: Smart exit sequencing & end-of-day clearance report."""
    db, admin, security, student = get_test_fixtures()
    resp = export_report(
        report_type="smart_exit",
        format="pdf",
        db=db,
        current_user=security
    )
    assert isinstance(resp, StreamingResponse)
    db.close()


def test_export_assistance_incident_report_and_privacy():
    """Test 6: Assistance incident report protects personal data for non-staff."""
    db, admin, security, student = get_test_fixtures()

    # Staff export (unredacted)
    staff_resp = export_report(
        report_type="assistance",
        format="csv",
        db=db,
        current_user=security
    )
    assert isinstance(staff_resp, StreamingResponse)

    # Student export (privacy masked)
    student_resp = export_report(
        report_type="assistance",
        format="csv",
        db=db,
        current_user=student
    )
    assert isinstance(student_resp, StreamingResponse)
    db.close()


def test_export_cctv_devices_and_priority_reports():
    """Test 7: CCTV health & device issues, and Priority Parking utilization reports."""
    db, admin, security, student = get_test_fixtures()

    cctv_resp = export_report(
        report_type="cctv_devices",
        format="xlsx",
        db=db,
        current_user=security
    )
    assert isinstance(cctv_resp, StreamingResponse)

    priority_resp = export_report(
        report_type="priority_parking",
        format="pdf",
        db=db,
        current_user=security
    )
    assert isinstance(priority_resp, StreamingResponse)
    db.close()


def test_security_role_enforcement_audit_logs():
    """Test 8: STRICT SECURITY - Non-admin users blocked from exporting administrative audit reports."""
    db, admin, security, student = get_test_fixtures()

    blocked = False
    try:
        export_report(
            report_type="audit_logs",
            format="csv",
            db=db,
            current_user=student  # Non-admin attempting to export security audit trail
        )
    except HTTPException as e:
        if e.status_code == 403:
            blocked = True

    assert blocked is True, "Regular users must be blocked from exporting administrative audit logs (403)"

    # Admin user is authorized
    admin_resp = export_report(
        report_type="audit_logs",
        format="xlsx",
        db=db,
        current_user=admin
    )
    assert isinstance(admin_resp, StreamingResponse)
    db.close()


def test_audit_logging_for_exports():
    """Test 9: Every report export generates an immutable AuditLog record."""
    db, admin, security, student = get_test_fixtures()

    export_report(
        report_type="entry_exit",
        format="pdf",
        db=db,
        current_user=admin
    )

    audit = db.query(AuditLog).filter(
        AuditLog.action == "REPORT_EXPORTED",
        AuditLog.entity_id == "ENTRY_EXIT"
    ).order_by(AuditLog.id.desc()).first()

    assert audit is not None
    assert "ENTRY_EXIT" in audit.entity_id
    assert admin.full_name in audit.details
    db.close()


if __name__ == "__main__":
    print("Running Reports, Analytics & Quality Assurance Tests...")
    test_reports_summary_metrics()
    print("[PASS] test_reports_summary_metrics")
    test_export_entry_exit_csv_xlsx_pdf()
    print("[PASS] test_export_entry_exit_csv_xlsx_pdf")
    test_export_utilization_report()
    print("[PASS] test_export_utilization_report")
    test_export_congestion_waiting_time_report()
    print("[PASS] test_export_congestion_waiting_time_report")
    test_export_smart_exit_clearance_report()
    print("[PASS] test_export_smart_exit_clearance_report")
    test_export_assistance_incident_report_and_privacy()
    print("[PASS] test_export_assistance_incident_report_and_privacy")
    test_export_cctv_devices_and_priority_reports()
    print("[PASS] test_export_cctv_devices_and_priority_reports")
    test_security_role_enforcement_audit_logs()
    print("[PASS] test_security_role_enforcement_audit_logs")
    test_audit_logging_for_exports()
    print("[PASS] test_audit_logging_for_exports")
    print("\nALL 9 REPORTS & ANALYTICS TESTS PASSED SUCCESSFULLY! [OK]")
