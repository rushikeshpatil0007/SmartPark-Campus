import random
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import or_, desc, asc
from typing import List, Optional
from datetime import datetime

from backend.app.database import get_db
from backend.app.models.models import VehicleSession, ParkingSlot, ParkingZone, User
from backend.app.schemas.schemas import (
    VehicleSessionCreate, VehicleSessionExit, PlateCorrectionRequest,
    VehicleSessionOut
)
from backend.app.api.deps import get_current_user, require_roles, log_audit

router = APIRouter(prefix="/sessions", tags=["Vehicle Sessions"])

@router.get("", response_model=dict)
def get_sessions(
    status: Optional[str] = None,
    plate_search: Optional[str] = None,
    zone_id: Optional[int] = None,
    is_simulated: Optional[bool] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    page: int = Query(1, ge=1),
    limit: int = Query(15, ge=1, le=100),
    sort_by: str = "entry_time",
    sort_order: str = "desc",
    db: Session = Depends(get_db)
):
    query = db.query(VehicleSession)

    if status and status != "ALL":
        query = query.filter(VehicleSession.status == status)
    if plate_search:
        query = query.filter(VehicleSession.plate_number.ilike(f"%{plate_search.strip()}%"))
    if zone_id:
        query = query.filter(VehicleSession.zone_id == zone_id)
    if is_simulated is not None:
        query = query.filter(VehicleSession.is_simulated == is_simulated)
    if start_date:
        try:
            s_dt = datetime.fromisoformat(start_date)
            query = query.filter(VehicleSession.entry_time >= s_dt)
        except ValueError:
            pass
    if end_date:
        try:
            e_dt = datetime.fromisoformat(end_date)
            query = query.filter(VehicleSession.entry_time <= e_dt)
        except ValueError:
            pass

    total = query.count()

    order_col = getattr(VehicleSession, sort_by, VehicleSession.entry_time)
    if sort_order.lower() == "asc":
        query = query.order_by(asc(order_col))
    else:
        query = query.order_by(desc(order_col))

    sessions = query.offset((page - 1) * limit).limit(limit).all()

    items = []
    for s in sessions:
        z_name = s.zone.name if s.zone else None
        s_num = s.slot.slot_number if s.slot else None
        items.append({
            "id": s.id,
            "session_code": s.session_code,
            "plate_number": s.plate_number,
            "vehicle_type": s.vehicle_type,
            "entry_time": s.entry_time,
            "exit_time": s.exit_time,
            "entry_gate": s.entry_gate,
            "exit_gate": s.exit_gate,
            "zone_id": s.zone_id,
            "zone_name": z_name,
            "slot_id": s.slot_id,
            "slot_number": s_num,
            "status": s.status,
            "duration_minutes": s.duration_minutes,
            "fee_amount": s.fee_amount,
            "payment_status": s.payment_status,
            "is_simulated": s.is_simulated,
            "notes": s.notes,
            "corrected_from_plate": s.corrected_from_plate,
            "fastag_rfid": s.fastag_rfid
        })

    return {
        "items": items,
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": (total + limit - 1) // limit
    }

@router.get("/check-duplicate/{plate_number}")
def check_duplicate_open_session(plate_number: str, db: Session = Depends(get_db)):
    """
    Detects if there is already an ACTIVE open parking session for this plate number.
    Requirement: Detect duplicate open parking sessions.
    """
    clean_plate = plate_number.strip().upper()
    existing_session = db.query(VehicleSession).filter(
        VehicleSession.plate_number == clean_plate,
        VehicleSession.status == "ACTIVE"
    ).first()

    if existing_session:
        return {
            "has_duplicate": True,
            "session_id": existing_session.id,
            "session_code": existing_session.session_code,
            "entry_time": existing_session.entry_time.isoformat(),
            "entry_gate": existing_session.entry_gate,
            "message": f"WARNING: Active open session already exists for vehicle {clean_plate} (entered at {existing_session.entry_gate} at {existing_session.entry_time.strftime('%H:%M:%S')})."
        }

    return {"has_duplicate": False, "message": "No active open session found for this plate."}

@router.post("/entry", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def record_vehicle_entry(
    entry_in: VehicleSessionCreate,
    allow_duplicate: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    clean_plate = entry_in.plate_number.strip().upper()

    # Check duplicate open session
    duplicate = db.query(VehicleSession).filter(
        VehicleSession.plate_number == clean_plate,
        VehicleSession.status == "ACTIVE"
    ).first()

    if duplicate and not allow_duplicate:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"DUPLICATE_OPEN_SESSION: Vehicle {clean_plate} already has an active open session #{duplicate.session_code} entered at {duplicate.entry_gate}."
        )

    # Assign slot if requested or find available slot in zone
    slot = None
    if entry_in.slot_id:
        slot = db.query(ParkingSlot).filter(ParkingSlot.id == entry_in.slot_id).first()
        if slot and slot.is_occupied:
            raise HTTPException(status_code=400, detail="Selected slot is currently occupied")
    elif entry_in.zone_id:
        slot = db.query(ParkingSlot).filter(
            ParkingSlot.zone_id == entry_in.zone_id,
            ParkingSlot.is_occupied == False,
            ParkingSlot.is_reserved == False
        ).first()

    session_code = f"SES-{datetime.utcnow().strftime('%y%m%d%H%M')}-{random.randint(100, 999)}"
    new_session = VehicleSession(
        session_code=session_code,
        plate_number=clean_plate,
        vehicle_type=entry_in.vehicle_type,
        entry_time=datetime.utcnow(),
        entry_gate=entry_in.entry_gate,
        zone_id=entry_in.zone_id,
        slot_id=slot.id if slot else None,
        status="ACTIVE",
        payment_status="PENDING",
        is_simulated=entry_in.is_simulated,
        notes=entry_in.notes
    )
    db.add(new_session)

    if slot:
        slot.is_occupied = True
        slot.current_plate = clean_plate
        slot.last_status_change = datetime.utcnow()

    db.commit()
    db.refresh(new_session)

    log_audit(
        db, action="VEHICLE_ENTRY_LOGGED", entity_type="SESSION", entity_id=new_session.id,
        details=f"Entry recorded for {clean_plate} at {entry_in.entry_gate}", user=current_user
    )

    return {
        "success": True,
        "message": f"Vehicle {clean_plate} entry successfully recorded.",
        "session": {
            "id": new_session.id,
            "session_code": new_session.session_code,
            "plate_number": new_session.plate_number,
            "entry_time": new_session.entry_time.isoformat(),
            "slot_number": slot.slot_number if slot else None
        }
    }

@router.post("/{session_id}/exit", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def record_vehicle_exit(
    session_id: int,
    exit_in: VehicleSessionExit,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    session = db.query(VehicleSession).filter(VehicleSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    if session.status == "COMPLETED":
        raise HTTPException(status_code=400, detail="Session already completed")

    now = datetime.utcnow()
    duration = max(1, int((now - session.entry_time).total_seconds() / 60))
    rate = session.zone.hourly_rate if session.zone else 20.0
    hours = max(1, (duration + 59) // 60)
    fee = hours * rate

    session.exit_time = now
    session.exit_gate = exit_in.exit_gate
    session.duration_minutes = duration
    session.fee_amount = fee
    session.payment_status = exit_in.payment_status
    session.status = "COMPLETED"
    if exit_in.notes:
        session.notes = f"{session.notes or ''} | Exit note: {exit_in.notes}"

    # Free up slot
    if session.slot:
        session.slot.is_occupied = False
        session.slot.current_plate = None
        session.slot.last_status_change = now

    db.commit()

    log_audit(
        db, action="VEHICLE_EXIT_LOGGED", entity_type="SESSION", entity_id=session.id,
        details=f"Exit recorded for {session.plate_number} at {exit_in.exit_gate}. Duration: {duration} mins, Fee: {fee}",
        user=current_user
    )

    return {
        "success": True,
        "message": f"Exit logged for {session.plate_number}. Duration: {duration} mins. Fee: ₹{fee:.2f}",
        "duration_minutes": duration,
        "fee_amount": fee
    }

@router.post("/{session_id}/correct-plate", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def correct_session_plate(
    session_id: int,
    correction: PlateCorrectionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Requirement: Allow manual number plate correction.
    Audits who changed the plate, from what value to what value, and reason.
    """
    session = db.query(VehicleSession).filter(VehicleSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    old_plate = session.plate_number
    new_plate = correction.corrected_plate.strip().upper()

    session.corrected_from_plate = old_plate
    session.plate_number = new_plate
    session.notes = f"{session.notes or ''} | Plate corrected from {old_plate} to {new_plate} by {current_user.full_name}. Reason: {correction.reason}"

    if session.slot and session.slot.current_plate == old_plate:
        session.slot.current_plate = new_plate

    db.commit()

    log_audit(
        db, action="PLATE_NUMBER_CORRECTED", entity_type="SESSION", entity_id=session.id,
        details=f"Plate corrected: '{old_plate}' -> '{new_plate}'. Reason: {correction.reason}",
        user=current_user
    )

    return {
        "success": True,
        "message": f"Plate successfully updated from {old_plate} to {new_plate}.",
        "old_plate": old_plate,
        "new_plate": new_plate
    }
