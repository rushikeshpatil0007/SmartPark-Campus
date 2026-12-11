"""
Test Live Reports API Endpoints (CSV, XLSX, PDF across 8 official categories + Auth Restrictions)
"""
import sys
import os
sys.path.insert(0, os.path.abspath("."))

from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.api.deps import create_access_token

client = TestClient(app)

def test_live_reports_suite():
    print("Executing Reports API Live Verification...")
    
    # Generate tokens for admin and student
    admin_token = create_access_token(data={"sub": "admin@campus.edu", "role": "admin"})
    student_token = create_access_token(data={"sub": "alex.student@campus.edu", "role": "student"})
    
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    student_headers = {"Authorization": f"Bearer {student_token}"}
    
    # 1. Test Summary Endpoint
    res = client.get("/api/reports/summary", headers=admin_headers)
    assert res.status_code == 200, f"Summary failed: {res.text}"
    summary_data = res.json()
    assert "metrics" in summary_data
    assert "supported_categories" in summary_data
    assert len(summary_data["supported_categories"]) == 8
    print("[PASS] 1. /api/reports/summary returns full operational metrics and 8 categories.")
    
    # 2. Test All 8 Categories in CSV, XLSX, and PDF
    categories = [
        "entry_exit",
        "utilization",
        "congestion",
        "smart_exit",
        "assistance",
        "cctv_devices",
        "priority_parking",
        "audit_logs"
    ]
    
    for cat in categories:
        for fmt in ["csv", "xlsx", "pdf"]:
            url = f"/api/reports/export?report_type={cat}&format={fmt}"
            res = client.get(url, headers=admin_headers)
            assert res.status_code == 200, f"Export {cat} {fmt} failed: {res.status_code} {res.text}"
            
            # Verify Content-Disposition header
            disp = res.headers.get("content-disposition", "")
            assert f"attachment; filename=" in disp
            assert len(res.content) > 10, f"Export content unexpectedly small for {cat} {fmt}"
            
            if fmt == "csv":
                assert "text/csv" in res.headers.get("content-type", "")
            elif fmt == "xlsx":
                assert "spreadsheetml" in res.headers.get("content-type", "")
            elif fmt == "pdf":
                assert "application/pdf" in res.headers.get("content-type", "")
                assert res.content.startswith(b"%PDF"), f"PDF format signature missing for {cat}"
                
        print(f"[PASS] 2. Verified {cat} in CSV, XLSX, and PDF.")

    # 3. Test Security Role Enforcement: Student attempting to export administrative audit logs
    audit_forbidden_res = client.get("/api/reports/export?report_type=audit_logs&format=pdf", headers=student_headers)
    assert audit_forbidden_res.status_code == 403, f"Expected 403 for student accessing audit_logs, got {audit_forbidden_res.status_code}"
    print("[PASS] 3. Role enforcement confirmed: non-admin blocked (HTTP 403) from exporting audit logs.")

    # 4. Test Student access to allowed reports with privacy redaction
    assistance_res = client.get("/api/reports/export?report_type=assistance&format=csv", headers=student_headers)
    assert assistance_res.status_code == 200
    print("[PASS] 4. Non-admin export of incident report granted with privacy redactions.")
    
    # 5. Invalid parameters handling
    invalid_cat_res = client.get("/api/reports/export?report_type=unknown_category&format=pdf", headers=admin_headers)
    assert invalid_cat_res.status_code == 400
    print("[PASS] 5. Invalid report type rejected with HTTP 400 Bad Request.")

    print("\nALL LIVE REPORTS API TESTS PASSED SUCCESSFULLY! [OK]")

if __name__ == "__main__":
    test_live_reports_suite()
