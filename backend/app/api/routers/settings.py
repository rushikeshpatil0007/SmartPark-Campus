from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import desc
from typing import List, Optional
from datetime import datetime

from backend.app.database import get_db
from backend.app.models.models import SystemSetting, AuditLog, User
from backend.app.schemas.schemas import SystemSettingOut, SystemSettingUpdate, AuditLogOut
from backend.app.api.deps import get_current_user, require_roles, log_audit
from backend.app.services.simulation_service import simulation_service

router = APIRouter(prefix="/settings", tags=["Settings & Audit Logs"])

@router.get("", response_model=List[SystemSettingOut])
def get_settings(db: Session = Depends(get_db)):
    return db.query(SystemSetting).all()

@router.put("/{key}", response_model=dict, dependencies=[Depends(require_roles(["admin"]))])
def update_setting(
    key: str,
    update: SystemSettingUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    setting = db.query(SystemSetting).filter(SystemSetting.setting_key == key).first()
    if not setting:
        raise HTTPException(status_code=404, detail="Setting key not found")

    old_val = setting.setting_value
    setting.setting_value = update.setting_value
    setting.updated_at = datetime.utcnow()
    db.commit()

    # Sync simulation status if SIMULATION_ENABLED changed
    if key == "SIMULATION_ENABLED":
        if update.setting_value.lower() == "true":
            simulation_service.start()
        else:
            simulation_service.stop()

    log_audit(
        db, action="SETTING_UPDATED", entity_type="SETTING", entity_id=key,
        details=f"Setting '{key}' modified from '{old_val}' to '{update.setting_value}'",
        user=current_user
    )

    return {"success": True, "key": key, "value": setting.setting_value}

@router.post("/simulation/toggle", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def toggle_simulation(
    enable: bool,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Toggles live background simulation mode.
    Clearly labelled so simulated events are distinct from real hardware/camera events.
    """
    if enable:
        simulation_service.start()
    else:
        simulation_service.stop()

    setting = db.query(SystemSetting).filter(SystemSetting.setting_key == "SIMULATION_ENABLED").first()
    if setting:
        setting.setting_value = "true" if enable else "false"
        setting.updated_at = datetime.utcnow()
        db.commit()

    log_audit(
        db, action="SIMULATION_TOGGLED", entity_type="SYSTEM", entity_id="SIMULATION",
        details=f"Simulation mode set to {enable}",
        user=current_user
    )

    return {
        "success": True,
        "simulation_running": simulation_service.is_running,
        "message": f"Simulation mode is now {'ACTIVE (generating simulated data with is_simulated=True)' if simulation_service.is_running else 'PAUSED'}."
    }

@router.get("/audit-logs", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def get_audit_logs(
    action: Optional[str] = None,
    entity_type: Optional[str] = None,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db)
):
    query = db.query(AuditLog)
    if action and action != "ALL":
        query = query.filter(AuditLog.action == action)
    if entity_type and entity_type != "ALL":
        query = query.filter(AuditLog.entity_type == entity_type)

    total = query.count()
    logs = query.order_by(desc(AuditLog.timestamp)).offset((page - 1) * limit).limit(limit).all()

    return {
        "items": [
            {
                "id": l.id,
                "user_id": l.user_id,
                "user_email": l.user_email,
                "action": l.action,
                "entity_type": l.entity_type,
                "entity_id": l.entity_id,
                "details": l.details,
                "ip_address": l.ip_address,
                "timestamp": l.timestamp
            }
            for l in logs
        ],
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": (total + limit - 1) // limit
    }
