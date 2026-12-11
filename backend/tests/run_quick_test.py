import os
os.environ["TESTING"] = "1"
from fastapi.testclient import TestClient
from backend.app.main import app

client = TestClient(app)
print("Testing /health...")
r = client.get("/health")
print("Status:", r.status_code, r.json())

print("Testing /api/dashboard/summary...")
r = client.get("/api/dashboard/summary")
print("Status:", r.status_code, "Zones:", len(r.json()["zone_breakdown"]))

print("Testing /api/auth/login...")
r = client.post("/api/auth/login", json={"email": "admin@campus.edu", "password": "Admin@123"})
print("Status:", r.status_code, "Role:", r.json()["role"])
token = r.json()["access_token"]

print("Testing /api/zones...")
r = client.get("/api/zones")
print("Status:", r.status_code, "Total zones:", len(r.json()))
