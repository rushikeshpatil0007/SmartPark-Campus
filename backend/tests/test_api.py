import os
os.environ["TESTING"] = "1"
import io
import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.services.seed_data import seed_database

client = TestClient(app)

@pytest.fixture(scope="session", autouse=True)
def setup_db():
    seed_database()

def test_health_check():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "healthy"

def test_auth_login():
    response = client.post("/api/auth/login", json={
        "email": "admin@campus.edu",
        "password": "Admin@123"
    })
    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["role"] == "admin"
    assert data["user"]["email"] == "admin@campus.edu"

def test_dashboard_summary():
    response = client.get("/api/dashboard/summary")
    assert response.status_code == 200
    data = response.json()
    assert "total_capacity" in data
    assert "total_occupied" in data
    assert "zone_breakdown" in data
    assert len(data["zone_breakdown"]) > 0

def test_duplicate_session_detection():
    # Login as admin to get token
    login_res = client.post("/api/auth/login", json={
        "email": "admin@campus.edu",
        "password": "Admin@123"
    })
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Plate KA01MJ7788 is already active in seed data
    dup_res = client.get("/api/sessions/check-duplicate/KA01MJ7788")
    assert dup_res.status_code == 200
    assert dup_res.json()["has_duplicate"] is True

    # Try recording entry with duplicate plate -> should return 409 Conflict
    conflict_res = client.post("/api/sessions/entry", json={
        "plate_number": "KA01MJ7788",
        "vehicle_type": "SUV",
        "entry_gate": "North Gate A"
    }, headers=headers)
    assert conflict_res.status_code == 409

def test_manual_plate_correction():
    login_res = client.post("/api/auth/login", json={
        "email": "admin@campus.edu",
        "password": "Admin@123"
    })
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Create a fresh session
    entry_res = client.post("/api/sessions/entry", json={
        "plate_number": "TEST9999",
        "vehicle_type": "CAR",
        "entry_gate": "North Gate B"
    }, headers=headers)
    assert entry_res.status_code == 200
    session_id = entry_res.json()["session"]["id"]

    # Perform manual correction
    corr_res = client.post(f"/api/sessions/{session_id}/correct-plate", json={
        "corrected_plate": "TEST8888",
        "reason": "Security guard verified plate mistyped"
    }, headers=headers)
    assert corr_res.status_code == 200
    assert corr_res.json()["new_plate"] == "TEST8888"

def test_opencv_ai_detection():
    login_res = client.post("/api/auth/login", json={
        "email": "admin@campus.edu",
        "password": "Admin@123"
    })
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Create a synthetic 100x100 RGB image in memory
    import cv2
    import numpy as np
    img = np.zeros((200, 300, 3), dtype=np.uint8)
    cv2.putText(img, "KA05MC2841", (30, 100), cv2.FONT_HERSHEY_SIMPLEX, 1, (255, 255, 255), 2)
    _, buffer = cv2.imencode('.jpg', img)

    response = client.post(
        "/api/ai/upload?gate_name=North+Gate+A",
        files={"file": ("test_car.jpg", buffer.tobytes(), "image/jpeg")},
        headers=headers
    )
    assert response.status_code == 200
    data = response.json()
    assert data["detected"] is True
    assert data["is_simulated"] is False  # Must be real image analysis!
    assert "bounding_box" in data
    assert "image_data_uri" in data

def test_reports_exports():
    login_res = client.post("/api/auth/login", json={
        "email": "admin@campus.edu",
        "password": "Admin@123"
    })
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Test CSV
    csv_res = client.get("/api/reports/export?report_type=sessions&format=csv", headers=headers)
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]

    # Test XLSX
    xlsx_res = client.get("/api/reports/export?report_type=sessions&format=xlsx", headers=headers)
    assert xlsx_res.status_code == 200
    assert "openxmlformats" in xlsx_res.headers["content-type"]

    # Test PDF
    pdf_res = client.get("/api/reports/export?report_type=sessions&format=pdf", headers=headers)
    assert pdf_res.status_code == 200
    assert "application/pdf" in pdf_res.headers["content-type"]
