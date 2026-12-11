from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List, Optional
from datetime import datetime

from backend.app.database import get_db
from backend.app.models.models import ParkingSlot, ParkingZone, User
from backend.app.schemas.schemas import (
    ParkingSlotOut, ParkingSlotCreate, ParkingSlotUpdate
)
from backend.app.api.deps import get_current_user, require_roles, log_audit

router = APIRouter(prefix="/slots", tags=["Parking Slots"])

@router.get("", response_model=List[ParkingSlotOut])
def get_slots(
    zone_id: Optional[int] = None,
    slot_type: Optional[str] = None,
    is_occupied: Optional[bool] = None,
    db: Session = Depends(get_db)
):
    query = db.query(ParkingSlot)
    if zone_id:
        query = query.filter(ParkingSlot.zone_id == zone_id)
    if slot_type:
        query = query.filter(ParkingSlot.slot_type == slot_type)
    if is_occupied is not None:
        query = query.filter(ParkingSlot.is_occupied == is_occupied)
    return query.order_by(ParkingSlot.id.asc()).all()

@router.post("", response_model=ParkingSlotOut, dependencies=[Depends(require_roles(["admin", "security"]))])
def create_slot(
    slot_in: ParkingSlotCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    zone = db.query(ParkingZone).filter(ParkingZone.id == slot_in.zone_id).first()
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found")

    new_slot = ParkingSlot(
        zone_id=slot_in.zone_id,
        slot_number=slot_in.slot_number,
        slot_type=slot_in.slot_type,
        floor_level=slot_in.floor_level,
        sensor_id=slot_in.sensor_id,
        is_occupied=False,
        is_reserved=False,
        last_status_change=datetime.utcnow()
    )
    db.add(new_slot)
    zone.total_capacity += 1
    db.commit()
    db.refresh(new_slot)

    log_audit(db, action="SLOT_CREATED", entity_type="SLOT", entity_id=new_slot.id, details=f"Created slot {new_slot.slot_number} in {zone.name}", user=current_user)
    return new_slot

@router.put("/{slot_id}", response_model=ParkingSlotOut, dependencies=[Depends(require_roles(["admin", "security"]))])
def update_slot(
    slot_id: int,
    slot_update: ParkingSlotUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    slot = db.query(ParkingSlot).filter(ParkingSlot.id == slot_id).first()
    if not slot:
        raise HTTPException(status_code=404, detail="Slot not found")

    for field, val in slot_update.model_dump(exclude_unset=True).items():
        setattr(slot, field, val)

    slot.last_status_change = datetime.utcnow()
    db.commit()
    db.refresh(slot)

    log_audit(db, action="SLOT_UPDATED", entity_type="SLOT", entity_id=slot.id, details=f"Updated slot {slot.slot_number}", user=current_user)
    return slot

@router.put("/{slot_id}/toggle-occupancy", response_model=ParkingSlotOut, dependencies=[Depends(require_roles(["admin", "security"]))])
def toggle_slot_occupancy(
    slot_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    slot = db.query(ParkingSlot).filter(ParkingSlot.id == slot_id).first()
    if not slot:
        raise HTTPException(status_code=404, detail="Slot not found")

    slot.is_occupied = not slot.is_occupied
    if not slot.is_occupied:
        slot.current_plate = None
    slot.last_status_change = datetime.utcnow()
    db.commit()
    db.refresh(slot)

    log_audit(db, action="SLOT_OCCUPANCY_TOGGLED", entity_type="SLOT", entity_id=slot.id, details=f"Slot {slot.slot_number} occupancy set to {slot.is_occupied}", user=current_user)
    return slot
