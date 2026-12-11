import os
from pydantic_settings import BaseSettings
from typing import List

class Settings(BaseSettings):
    PROJECT_NAME: str = "CampusPark AI - Smart Parking Management"
    API_V1_STR: str = "/api"
    SECRET_KEY: str = os.getenv("SECRET_KEY", "replace-this-secret-key-before-deployment")
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 1 day

    # Database
    DATABASE_URL: str = os.getenv(
        "DATABASE_URL", 
        "sqlite:///./campus_parking.db"
    )

    # Congestion & Alert Thresholds
    OCCUPANCY_WARNING_THRESHOLD: float = 75.0   # 75% triggers warning
    OCCUPANCY_CRITICAL_THRESHOLD: float = 90.0  # 90% triggers overcrowding alert
    GATE_QUEUE_WARNING_COUNT: int = 5            # 5+ waiting cars triggers congestion alert
    SPEED_LIMIT_KMH: int = 20                   # Campus internal road speed limit

    # Simulation & AI
    ENABLE_SIMULATION: bool = True
    SIMULATION_INTERVAL_SECONDS: int = 8

    # CORS
    BACKEND_CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
    ]

    class Config:
        env_file = ".env"
        case_sensitive = True

settings = Settings()
