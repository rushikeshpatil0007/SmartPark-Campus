from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from contextlib import asynccontextmanager
import os

from backend.app.config import settings
from backend.app.database import engine, Base
from backend.app.migrate import migrate_db
from backend.app.services.seed_data import seed_database
from backend.app.services.simulation_service import simulation_service

# Routers
from backend.app.api.routers import (
    auth, dashboard, zones, slots, sessions, ai_detection,
    congestion, smart_exit, cctv, assistance, priority, alerts,
    devices, reports, users, settings as settings_router, ws
)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialize DB & Seed Data
    Base.metadata.create_all(bind=engine)
    migrate_db()
    seed_database()

    # Start simulation if enabled and not in test mode
    if settings.ENABLE_SIMULATION and not os.getenv("TESTING"):
        simulation_service.start()

    yield

    # Clean shutdown
    if simulation_service.is_running:
        simulation_service.stop()

app = FastAPI(
    title=settings.PROJECT_NAME,
    description="Campus Smart Parking Management System API with YOLO ANPR, Congestion Control, and Live Surveillance",
    version="1.0.0",
    lifespan=lifespan
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount Routers
api_v1_prefix = settings.API_V1_STR
app.include_router(auth.router, prefix=api_v1_prefix)
app.include_router(dashboard.router, prefix=api_v1_prefix)
app.include_router(zones.router, prefix=api_v1_prefix)
app.include_router(slots.router, prefix=api_v1_prefix)
app.include_router(sessions.router, prefix=api_v1_prefix)
app.include_router(ai_detection.router, prefix=api_v1_prefix)
app.include_router(congestion.router, prefix=api_v1_prefix)
app.include_router(smart_exit.router, prefix=api_v1_prefix)
app.include_router(cctv.router, prefix=api_v1_prefix)
app.include_router(assistance.router, prefix=api_v1_prefix)
app.include_router(priority.router, prefix=api_v1_prefix)
app.include_router(alerts.router, prefix=api_v1_prefix)
app.include_router(devices.router, prefix=api_v1_prefix)
app.include_router(reports.router, prefix=api_v1_prefix)
app.include_router(users.router, prefix=api_v1_prefix)
app.include_router(settings_router.router, prefix=api_v1_prefix)
app.include_router(ws.router)

@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "service": settings.PROJECT_NAME,
        "simulation_running": simulation_service.is_running
    }

# Check if frontend/dist exists to serve the full SPA directly with catch-all fallback
dist_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "frontend", "dist")
if os.path.exists(dist_dir):
    assets_dir = os.path.join(dist_dir, "assets")
    if os.path.exists(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"])
    async def serve_spa(full_path: str):
        # Prevent catching API, docs, and health
        file_path = os.path.join(dist_dir, full_path)
        if full_path and os.path.exists(file_path) and os.path.isfile(file_path):
            return FileResponse(file_path)
        return FileResponse(os.path.join(dist_dir, "index.html"))
else:
    @app.get("/")
    def root():
        return {
            "name": settings.PROJECT_NAME,
            "docs": "/docs",
            "health": "/health",
            "api_v1": settings.API_V1_STR
        }
