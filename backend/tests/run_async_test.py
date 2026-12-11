import asyncio
import httpx
from backend.app.main import app

async def main():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        r = await client.get("/health")
        print("Health Status:", r.status_code, r.json())

        r = await client.post("/api/auth/login", json={"email": "admin@campus.edu", "password": "Admin@123"})
        print("Login Status:", r.status_code, "Role:", r.json()["role"])
        token = r.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        r = await client.get("/api/dashboard/summary", headers=headers)
        print("Dashboard Summary:", r.status_code, "Capacity:", r.json()["total_capacity"], "Occupied:", r.json()["total_occupied"])

        r = await client.get("/api/zones", headers=headers)
        print("Zones count:", len(r.json()))

        # Test duplicate session check
        r = await client.get("/api/sessions/check-duplicate/KA01MJ7788", headers=headers)
        print("Duplicate check KA01MJ7788:", r.json()["has_duplicate"])

asyncio.run(main())
