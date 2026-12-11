from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from typing import Dict, Any, List, Optional
import datetime

from backend.app.database import get_db
from backend.app.models.models import ParkingZone, VehicleSession, OvercrowdingAlert, User, AuditLog
from backend.app.services.traffic.traffic_service import traffic_service
from backend.app.api.deps import get_current_user, require_roles

router = APIRouter(prefix="/congestion", tags=["Traffic & Congestion Analytics"])


@router.get("/analytics", response_model=dict)
def get_congestion_analytics(db: Session = Depends(get_db)):
    """
    Returns real-time congestion analytics:
    - Queue lengths and waiting times by gate and zone
    - Zone occupancies against configurable warning & critical thresholds
    - Active overcrowding conditions
    - Overall campus congestion index
    - Near-term predictive demand forecast
    """
    return traffic_service.get_full_traffic_analytics(db)


@router.get("/forecast", response_model=dict)
def get_near_term_demand_forecast(db: Session = Depends(get_db)):
    """
    Predicts near-term parking demand using historical entry and exit patterns.
    Projects +1h, +2h, +3h, +4h arrival and departure turnover.
    """
    return traffic_service.predict_near_term_demand(db)


@router.get("/thresholds", response_model=List[dict])
def get_zone_thresholds(db: Session = Depends(get_db)):
    """Retrieves warning and critical occupancy thresholds for all parking zones."""
    zones = db.query(ParkingZone).filter(ParkingZone.is_active == True).all()
    return [
        {
            "zone_id": z.id,
            "zone_code": z.code,
            "zone_name": z.name,
            "total_capacity": z.total_capacity,
            "warning_threshold_pct": z.warning_threshold_pct or 75.0,
            "critical_threshold_pct": z.critical_threshold_pct or 90.0
        }
        for z in zones
    ]


@router.put("/thresholds/{zone_id}", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def update_zone_thresholds(
    zone_id: int,
    warning_pct: float = Query(..., ge=40.0, le=95.0),
    critical_pct: float = Query(..., ge=50.0, le=100.0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Configures occupancy warning and critical thresholds for a zone."""
    if warning_pct >= critical_pct:
        raise HTTPException(status_code=400, detail="Warning threshold must be strictly less than critical threshold")

    zone = db.query(ParkingZone).filter(ParkingZone.id == zone_id).first()
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found")

    old_warn = zone.warning_threshold_pct
    old_crit = zone.critical_threshold_pct

    zone.warning_threshold_pct = warning_pct
    zone.critical_threshold_pct = critical_pct
    db.commit()

    # Log audit
    audit = AuditLog(
        user_id=current_user.id,
        user_email=current_user.email,
        action="ZONE_THRESHOLDS_UPDATED",
        entity_type="ZONE",
        entity_id=str(zone.id),
        details=(
            f"Zone {zone.name} thresholds updated: Warning {old_warn}% -> {warning_pct}%, "
            f"Critical {old_crit}% -> {critical_pct}% by {current_user.full_name}"
        ),
        timestamp=datetime.datetime.utcnow()
    )
    db.add(audit)
    db.commit()

    return {
        "success": True,
        "zone_id": zone.id,
        "zone_name": zone.name,
        "warning_threshold_pct": zone.warning_threshold_pct,
        "critical_threshold_pct": zone.critical_threshold_pct
    }


@router.post("/evaluate-alerts", response_model=dict)
def trigger_alert_evaluation(db: Session = Depends(get_db)):
    """Triggers instant re-evaluation of zone overcrowding alerts."""
    occupancies = traffic_service.get_zone_occupancies(db)
    active_alerts = db.query(OvercrowdingAlert).filter(OvercrowdingAlert.is_active == True).count()
    return {
        "success": True,
        "evaluated_zones": len(occupancies),
        "active_alerts_count": active_alerts
    }
