from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import desc, or_
from typing import List, Optional, Dict, Any
from datetime import datetime

from backend.app.database import get_db
from backend.app.models.models import (
    PriorityReservation, ParkingSlot, ParkingZone, User,
    OvercrowdingAlert, AuditLog, RouteCondition
)
from backend.app.schemas.schemas import (
    PriorityReservationCreate, PriorityReservationOut,
    PriorityReservationOverrideRequest, RestrictedSlotCheckRequest, RestrictedSlotCheckResponse
)
from backend.app.api.deps import get_current_user, require_roles, log_audit

router = APIRouter(prefix="/priority", tags=["Priority Parking Management"])

CAMPUS_POLICY_CATEGORIES = [
    {
        "category": "ACCESSIBLE",
        "name": "Accessible / Handicap Permit Bays",
        "description": "Reserved for students, faculty, or visitors with certified disability or mobility impairment.",
        "max_duration_hours": 12,
        "is_emergency_route": False,
        "requires_authorization": True
    },
    {
        "category": "EMERGENCY",
        "name": "Emergency Medical & Quick-Response Bays",
        "description": "Strictly reserved for campus ambulances, fire services, and security patrol units on active duty.",
        "max_duration_hours": 24,
        "is_emergency_route": True,
        "requires_authorization": True
    },
    {
        "category": "FACULTY",
        "name": "Faculty & Administrative Leadership",
        "description": "Reserved for professors, deans, and senior research fellows in primary academic plazas.",
        "max_duration_hours": 10,
        "is_emergency_route": False,
        "requires_authorization": True
    },
    {
        "category": "VISITOR",
        "name": "Official Campus Guests & Dignitaries",
        "description": "Dedicated visitor parking near administration, convocation, and guest house.",
        "max_duration_hours": 8,
        "is_emergency_route": False,
        "requires_authorization": False
    },
    {
        "category": "GENERAL",
        "name": "General Permit Priority Booking",
        "description": "General student and staff priority booking during peak exam and convocation periods.",
        "max_duration_hours": 6,
        "is_emergency_route": False,
        "requires_authorization": False
    }
]


@router.get("/categories", response_model=List[dict])
def get_priority_categories():
    """Returns campus parking policy categories and reservation rules."""
    return CAMPUS_POLICY_CATEGORIES


@router.get("/reservations", response_model=List[PriorityReservationOut])
def get_priority_reservations(
    category: Optional[str] = None,
    status: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """
    Lists priority reservations with dynamic expiry evaluation.
    Supports filtering by category (ACCESSIBLE, EMERGENCY, FACULTY, VISITOR, GENERAL) and status.
    """
    now = datetime.utcnow()
    query = db.query(PriorityReservation)

    if category and category != "ALL":
        query = query.filter(PriorityReservation.reservation_type == category.upper())
    if status and status != "ALL":
        query = query.filter(PriorityReservation.status == status.upper())

    reservations = query.order_by(desc(PriorityReservation.created_at)).all()
    results = []

    for r in reservations:
        # Evaluate automatic expiry
        current_status = r.status
        if current_status == "ACTIVE" and r.end_time < now:
            current_status = "EXPIRED"
            r.status = "EXPIRED"
            if r.slot:
                r.slot.is_reserved = False
            db.commit()

        results.append({
            "id": r.id,
            "user_id": r.user_id,
            "user_name": r.user.full_name if r.user else "Unknown User",
            "slot_id": r.slot_id,
            "slot_number": r.slot.slot_number if r.slot else "Unassigned Bay",
            "zone_id": r.zone_id,
            "zone_name": r.slot.zone.name if r.slot and r.slot.zone else "Priority Sector",
            "reservation_type": r.reservation_type,
            "plate_number": r.plate_number,
            "driver_name": r.driver_name,
            "driver_phone": r.driver_phone,
            "start_time": r.start_time,
            "end_time": r.end_time,
            "reason": r.reason,
            "status": current_status,
            "is_emergency_route": r.is_emergency_route or False,
            "override_reason": r.override_reason,
            "created_at": r.created_at
        })

    return results


@router.post("/reservations", response_model=dict)
def create_priority_reservation(
    res_in: PriorityReservationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Creates a priority parking reservation.
    CRITICAL POLICY ENFORCEMENT:
    - Normal reservations are strictly prevented from using emergency slots or routes.
    - Emergency slots require authorized emergency vehicle classification.
    """
    now = datetime.utcnow()
    res_type = res_in.reservation_type.upper()
    if res_type not in ["ACCESSIBLE", "EMERGENCY", "FACULTY", "VISITOR", "GENERAL"]:
        res_type = "FACULTY"

    slot = None
    if res_in.slot_id:
        slot = db.query(ParkingSlot).filter(ParkingSlot.id == res_in.slot_id).first()
        if not slot:
            raise HTTPException(status_code=404, detail="Requested parking slot not found")

    # RULE 1: Prevent normal reservations from using emergency routes or emergency bays
    is_emergency_slot = (slot and (slot.slot_type == "EMERGENCY" or slot.sensor_id == "EMERGENCY_BAY"))
    if res_in.is_emergency_route or is_emergency_slot or res_type == "EMERGENCY":
        if res_type != "EMERGENCY" or current_user.role not in ["admin", "security"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "Campus Safety Violation: Normal reservations cannot use emergency slots or routes. "
                    "Emergency routes and bays are reserved strictly for medical ambulances, fire response, "
                    "and campus quick-response units per safety policy."
                )
            )

    # Check slot conflict
    if slot:
        existing = db.query(PriorityReservation).filter(
            PriorityReservation.slot_id == slot.id,
            PriorityReservation.status == "ACTIVE",
            PriorityReservation.end_time > now
        ).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Slot {slot.slot_number} is already reserved for {existing.driver_name} ({existing.plate_number}) until {existing.end_time.strftime('%H:%M')}."
            )
        slot.is_reserved = True

    clean_plate = res_in.plate_number.strip().upper().replace(" ", "")

    reservation = PriorityReservation(
        user_id=current_user.id,
        slot_id=slot.id if slot else None,
        zone_id=res_in.zone_id,
        reservation_type=res_type,
        plate_number=clean_plate,
        driver_name=res_in.driver_name,
        driver_phone=res_in.driver_phone or current_user.phone_number,
        start_time=res_in.start_time or now,
        end_time=res_in.end_time,
        reason=res_in.reason,
        status="ACTIVE",
        is_emergency_route=bool(res_in.is_emergency_route or res_type == "EMERGENCY"),
        created_at=now
    )
    db.add(reservation)
    db.commit()
    db.refresh(reservation)

    log_audit(
        db,
        action="PRIORITY_RESERVED",
        entity_type="PRIORITY",
        entity_id=str(reservation.id),
        details=(
            f"Priority reservation created for {clean_plate} ({res_type}) "
            f"in Zone #{res_in.zone_id} by {current_user.full_name}"
        ),
        user=current_user
    )

    return {
        "success": True,
        "message": f"Priority parking reservation secured for {res_in.driver_name} ({clean_plate}).",
        "reservation_id": reservation.id,
        "category": res_type,
        "slot_assigned": slot.slot_number if slot else "Floating Reserved"
    }


@router.post("/check-restricted-slot", response_model=RestrictedSlotCheckResponse)
def check_restricted_slot_violation(
    payload: RestrictedSlotCheckRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Checks if a vehicle occupying a slot is authorized.
    CRITICAL POLICY ENFORCEMENT:
    - If an unauthorized vehicle occupies a restricted slot (ACCESSIBLE, EMERGENCY, FACULTY, VIP),
      staff is immediately alerted via an OvercrowdingAlert / Security Violation alarm.
    """
    slot = db.query(ParkingSlot).filter(ParkingSlot.id == payload.slot_id).first()
    if not slot:
        raise HTTPException(status_code=404, detail="Slot not found")

    clean_plate = payload.detected_plate.strip().upper().replace(" ", "")
    slot_type = (slot.slot_type or "STANDARD").upper()
    is_restricted = slot_type in ["HANDICAP", "ACCESSIBLE", "EMERGENCY", "VIP", "FACULTY"]

    if not is_restricted:
        return RestrictedSlotCheckResponse(
            slot_id=slot.id,
            slot_number=slot.slot_number,
            slot_type=slot_type,
            is_restricted=False,
            is_authorized=True,
            reservation_matched=False,
            violation_detected=False,
            alert_message=None
        )

    now = datetime.utcnow()

    # 1. Check if plate has an active reservation for this slot
    matching_res = db.query(PriorityReservation).filter(
        PriorityReservation.slot_id == slot.id,
        PriorityReservation.plate_number == clean_plate,
        PriorityReservation.status == "ACTIVE",
        PriorityReservation.end_time > now
    ).first()

    # 2. Check if plate belongs to a registered user with authorized role
    matching_user = db.query(User).filter(
        User.vehicle_number.ilike(f"%{clean_plate}%")
    ).first()

    is_authorized = False
    if matching_res:
        is_authorized = True
    elif matching_user:
        if slot_type in ["VIP", "FACULTY"] and matching_user.role in ["faculty", "admin"]:
            is_authorized = True
        elif slot_type in ["EMERGENCY"] and matching_user.role in ["security", "admin"]:
            is_authorized = True

    violation_detected = not is_authorized
    alert_msg = None

    if violation_detected:
        alert_msg = (
            f"Unauthorized Vehicle Violation: Vehicle '{clean_plate}' unlawfully occupying restricted "
            f"{slot_type} bay {slot.slot_number} (Zone: {slot.zone.name if slot.zone else 'Main'}). "
            f"Security staff intervention required."
        )

        # Alert staff by registering alert in database
        if slot.zone_id:
            alert = OvercrowdingAlert(
                zone_id=slot.zone_id,
                alert_level="CRITICAL",
                current_occupancy_pct=100.0,
                message=alert_msg,
                is_active=True,
                triggered_at=now
            )
            db.add(alert)
            db.commit()

        # Audit log violation
        log_audit(
            db,
            action="RESTRICTED_SLOT_VIOLATION",
            entity_type="SLOT",
            entity_id=str(slot.id),
            details=alert_msg,
            user=current_user
        )

    return RestrictedSlotCheckResponse(
        slot_id=slot.id,
        slot_number=slot.slot_number,
        slot_type=slot_type,
        is_restricted=True,
        is_authorized=is_authorized,
        reservation_matched=bool(matching_res),
        violation_detected=violation_detected,
        alert_message=alert_msg
    )


@router.post("/reservations/{res_id}/override", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def override_priority_reservation(
    res_id: int,
    payload: PriorityReservationOverrideRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Security manual override for priority reservations (e.g. reassigning bay or emergency release).
    Requires documented override reason and logs immutable AuditLog.
    """
    if not payload.override_reason or not payload.override_reason.strip():
        raise HTTPException(status_code=400, detail="Documented override reason is mandatory")

    res = db.query(PriorityReservation).filter(PriorityReservation.id == res_id).first()
    if not res:
        raise HTTPException(status_code=404, detail="Reservation not found")

    old_slot_str = res.slot.slot_number if res.slot else "Unassigned"

    if payload.new_slot_id:
        new_slot = db.query(ParkingSlot).filter(ParkingSlot.id == payload.new_slot_id).first()
        if not new_slot:
            raise HTTPException(status_code=404, detail="New requested slot not found")
        if res.slot:
            res.slot.is_reserved = False
        new_slot.is_reserved = True
        res.slot_id = new_slot.id

    res.override_by_user_id = current_user.id
    res.override_reason = payload.override_reason.strip()
    res.override_at = datetime.utcnow()
    db.commit()

    log_audit(
        db,
        action="PRIORITY_OVERRIDE",
        entity_type="PRIORITY",
        entity_id=str(res.id),
        details=(
            f"Reservation #{res.id} ({res.plate_number}) overridden by {current_user.full_name}. "
            f"Slot: {old_slot_str} -> {res.slot.slot_number if res.slot else 'Unassigned'}. "
            f"Reason: {payload.override_reason}"
        ),
        user=current_user
    )

    return {
        "success": True,
        "message": f"Reservation #{res.id} successfully overridden.",
        "reservation_id": res.id,
        "override_reason": res.override_reason
    }


@router.delete("/reservations/{res_id}", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def cancel_priority_reservation(
    res_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Cancels an active priority reservation and frees the allocated bay."""
    res = db.query(PriorityReservation).filter(PriorityReservation.id == res_id).first()
    if not res:
        raise HTTPException(status_code=404, detail="Reservation not found")

    res.status = "CANCELLED"
    if res.slot:
        res.slot.is_reserved = False

    db.commit()

    log_audit(
        db,
        action="PRIORITY_CANCELLED",
        entity_type="PRIORITY",
        entity_id=str(res.id),
        details=f"Reservation {res_id} for {res.plate_number} cancelled by {current_user.full_name}",
        user=current_user
    )

    return {
        "success": True,
        "message": f"Reservation #{res_id} cancelled. Parking slot freed.",
        "reservation_id": res_id
    }


@router.get("/report", response_model=dict)
def get_priority_parking_report(db: Session = Depends(get_db)):
    """Generates utilization, occupancy, and violation report across priority categories."""
    now = datetime.utcnow()
    reservations = db.query(PriorityReservation).all()

    category_counts: Dict[str, int] = {}
    status_counts: Dict[str, int] = {"ACTIVE": 0, "EXPIRED": 0, "CANCELLED": 0, "OCCUPIED": 0}

    for r in reservations:
        cat = r.reservation_type or "FACULTY"
        category_counts[cat] = category_counts.get(cat, 0) + 1
        st = r.status or "ACTIVE"
        status_counts[st] = status_counts.get(st, 0) + 1

    # Occupied priority slots
    priority_slots = db.query(ParkingSlot).filter(
        ParkingSlot.slot_type.in_(["HANDICAP", "VIP", "EV", "EMERGENCY"])
    ).all()

    total_priority_bays = len(priority_slots)
    occupied_priority_bays = sum(1 for s in priority_slots if s.is_occupied)

    return {
        "report_title": "Campus Priority & Reserved Parking Compliance Report",
        "generated_at": now.isoformat(),
        "total_priority_bays": total_priority_bays,
        "occupied_priority_bays": occupied_priority_bays,
        "priority_occupancy_pct": round((occupied_priority_bays / max(1, total_priority_bays)) * 100.0, 1),
        "total_reservations": len(reservations),
        "status_breakdown": status_counts,
        "category_breakdown": category_counts
    }
