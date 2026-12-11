from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List, Optional

from backend.app.database import get_db
from backend.app.models.models import ParkingZone, ParkingSlot, User
from backend.app.schemas.schemas import (
    ParkingZoneCreate, ParkingZoneUpdate, ParkingZoneOut, ParkingSlotOut
)
from backend.app.api.deps import get_current_user, require_roles, log_audit

router = APIRouter(prefix="/zones", tags=["Parking Zones"])

@router.get("", response_model=List[ParkingZoneOut])
def get_all_zones(db: Session = Depends(get_db)):
    zones = db.query(ParkingZone).filter(ParkingZone.is_active == True).all()
    results = []
    for z in zones:
        occ = db.query(ParkingSlot).filter(ParkingSlot.zone_id == z.id, ParkingSlot.is_occupied == True).count()
        res = db.query(ParkingSlot).filter(ParkingSlot.zone_id == z.id, ParkingSlot.is_reserved == True).count()
        avail = max(0, z.total_capacity - occ)
        pct = round((occ / z.total_capacity * 100), 1) if z.total_capacity > 0 else 0.0

        zone_dict = {
            "id": z.id,
            "code": z.code,
            "name": z.name,
            "description": z.description,
            "category": z.category,
            "total_capacity": z.total_capacity,
            "hourly_rate": z.hourly_rate,
            "color_hex": z.color_hex,
            "warning_threshold_pct": z.warning_threshold_pct,
            "critical_threshold_pct": z.critical_threshold_pct,
            "is_active": z.is_active,
            "created_at": z.created_at,
            "occupied_count": occ,
            "available_count": avail,
            "reserved_count": res,
            "occupancy_pct": pct
        }
        results.append(zone_dict)
    return results

@router.post("", response_model=ParkingZoneOut, dependencies=[Depends(require_roles(["admin"]))])
def create_zone(
    zone_in: ParkingZoneCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    existing = db.query(ParkingZone).filter(ParkingZone.code == zone_in.code).first()
    if existing:
        raise HTTPException(status_code=400, detail="Zone code already exists")

    new_zone = ParkingZone(**zone_in.model_dump())
    db.add(new_zone)
    db.commit()
    db.refresh(new_zone)

    # Automatically create initial slots for this zone
    for i in range(1, new_zone.total_capacity + 1):
        slot = ParkingSlot(
            zone_id=new_zone.id,
            slot_number=f"{new_zone.code[:4]}-{i:02d}",
            slot_type="STANDARD",
            floor_level="G",
            is_occupied=False,
            is_reserved=False,
            sensor_id=f"SENS-{new_zone.code[:3]}-{i:03d}"
        )
        db.add(slot)
    db.commit()

    log_audit(db, action="ZONE_CREATED", entity_type="ZONE", entity_id=new_zone.id, details=f"Created zone {new_zone.name}", user=current_user)

    return {
        **new_zone.__dict__,
        "occupied_count": 0,
        "available_count": new_zone.total_capacity,
        "reserved_count": 0,
        "occupancy_pct": 0.0
    }

@router.put("/{zone_id}", response_model=ParkingZoneOut, dependencies=[Depends(require_roles(["admin", "security"]))])
def update_zone(
    zone_id: int,
    zone_update: ParkingZoneUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    zone = db.query(ParkingZone).filter(ParkingZone.id == zone_id).first()
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found")

    for field, val in zone_update.model_dump(exclude_unset=True).items():
        setattr(zone, field, val)

    db.commit()
    db.refresh(zone)

    occ = db.query(ParkingSlot).filter(ParkingSlot.zone_id == zone.id, ParkingSlot.is_occupied == True).count()
    res = db.query(ParkingSlot).filter(ParkingSlot.zone_id == zone.id, ParkingSlot.is_reserved == True).count()

    log_audit(db, action="ZONE_UPDATED", entity_type="ZONE", entity_id=zone.id, details=f"Updated zone {zone.name}", user=current_user)

    return {
        **zone.__dict__,
        "occupied_count": occ,
        "available_count": max(0, zone.total_capacity - occ),
        "reserved_count": res,
        "occupancy_pct": round((occ / zone.total_capacity * 100), 1) if zone.total_capacity > 0 else 0.0
    }

@router.get("/{zone_id}/slots", response_model=List[ParkingSlotOut])
def get_zone_slots(zone_id: int, db: Session = Depends(get_db)):
    slots = db.query(ParkingSlot).filter(ParkingSlot.zone_id == zone_id).order_by(ParkingSlot.id.asc()).all()
    return slots
