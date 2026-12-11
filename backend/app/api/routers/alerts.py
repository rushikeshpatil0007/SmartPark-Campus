from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import desc
from typing import List, Optional
from datetime import datetime

from backend.app.database import get_db
from backend.app.models.models import OvercrowdingAlert, ParkingZone, User
from backend.app.schemas.schemas import OvercrowdingAlertOut, AlertAcknowledgeRequest
from backend.app.api.deps import get_current_user, require_roles, log_audit

router = APIRouter(prefix="/alerts", tags=["Overcrowding Alerts"])

@router.get("", response_model=List[OvercrowdingAlertOut])
def get_alerts(
    is_active: Optional[bool] = None,
    alert_level: Optional[str] = None,
    db: Session = Depends(get_db)
):
    query = db.query(OvercrowdingAlert)
    if is_active is not None:
        query = query.filter(OvercrowdingAlert.is_active == is_active)
    if alert_level and alert_level != "ALL":
        query = query.filter(OvercrowdingAlert.alert_level == alert_level)

    alerts = query.order_by(desc(OvercrowdingAlert.triggered_at)).all()
    results = []
    for a in alerts:
        results.append({
            "id": a.id,
            "zone_id": a.zone_id,
            "zone_name": a.zone.name if a.zone else "Campus Wide",
            "alert_level": a.alert_level,
            "current_occupancy_pct": a.current_occupancy_pct,
            "message": a.message,
            "is_active": a.is_active,
            "triggered_at": a.triggered_at,
            "acknowledged_at": a.acknowledged_at,
            "acknowledged_by": a.acknowledged_by
        })
    return results

@router.post("/{alert_id}/acknowledge", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def acknowledge_alert(
    alert_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    alert = db.query(OvercrowdingAlert).filter(OvercrowdingAlert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")

    alert.is_active = False
    alert.acknowledged_at = datetime.utcnow()
    alert.acknowledged_by = current_user.full_name
    db.commit()

    log_audit(
        db, action="ALERT_ACKNOWLEDGED", entity_type="ALERT", entity_id=alert.id,
        details=f"Alert '{alert.message}' acknowledged by {current_user.full_name}",
        user=current_user
    )

    return {"success": True, "message": "Alert acknowledged and cleared from active alarms."}

@router.post("/broadcast", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def broadcast_manual_alert(
    zone_id: int,
    alert_level: str,
    message: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    zone = db.query(ParkingZone).filter(ParkingZone.id == zone_id).first()
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found")

    alert = OvercrowdingAlert(
        zone_id=zone.id,
        alert_level=alert_level,
        current_occupancy_pct=100.0,
        message=f"[MANUAL BROADCAST] {message}",
        is_active=True,
        triggered_at=datetime.utcnow()
    )
    db.add(alert)
    db.commit()

    log_audit(
        db, action="ALERT_BROADCAST", entity_type="ALERT", entity_id=alert.id,
        details=f"Manual alert broadcasted for {zone.name}: {message}",
        user=current_user
    )

    return {"success": True, "message": "Campus alert broadcasted successfully.", "alert_id": alert.id}
