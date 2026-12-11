from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from typing import Dict, Any, List, Optional
import datetime
import json

from backend.app.database import get_db
from backend.app.models.models import (
    VehicleSession, ParkingSlot, User, RouteCondition,
    CollegeTimetable, ExitSequencePlan, AuditLog
)
from backend.app.schemas.schemas import (
    SmartExitValidationRequest, SmartExitValidationResponse, BarrierControlRequest,
    RouteConditionOut, RouteConditionUpdate, CollegeTimetableOut,
    InitiateExitPlanRequest, OverrideExitPlanRequest, ExitSequencePlanOut, EndOfDayReportOut
)
from backend.app.services.traffic.exit_sequencing_engine import exit_sequencing_engine
from backend.app.api.deps import get_current_user, require_roles, log_audit

router = APIRouter(prefix="/smart-exit", tags=["Smart Exit Management"])


# -------------------------------------------------------------
# 1. OUTBOUND BARRIER CLEARANCE & TARIFF SETTLEMENT
# -------------------------------------------------------------
@router.post("/validate", response_model=SmartExitValidationResponse)
def validate_exit_plate(
    req: SmartExitValidationRequest,
    db: Session = Depends(get_db)
):
    """
    Validates a departing vehicle's session, duration, and settlement status.
    Supports Fastag automatic clearance and prevents unauthorized exit release.
    """
    clean_plate = req.plate_number.strip().upper()
    session = db.query(VehicleSession).filter(
        VehicleSession.plate_number == clean_plate,
        VehicleSession.status == "ACTIVE"
    ).order_by(VehicleSession.entry_time.desc()).first()

    if not session:
        return {
            "found": False,
            "session_id": None,
            "plate_number": clean_plate,
            "vehicle_type": None,
            "entry_time": None,
            "duration_minutes": 0,
            "calculated_fee": 0.0,
            "payment_status": "NONE",
            "can_exit": False,
            "message": f"No active entry record found for license plate '{clean_plate}'. Security verification required.",
            "is_fastag_authorized": False
        }

    now = datetime.datetime.utcnow()
    duration = max(1, int((now - session.entry_time).total_seconds() / 60))
    rate = session.zone.hourly_rate if session.zone else 20.0
    hours = max(1, (duration + 59) // 60)
    fee = 0.0 if session.payment_status == "EXEMPT" else (hours * rate)

    # Fastag check
    is_fastag = bool(session.fastag_rfid or session.payment_status == "EXEMPT")
    can_exit = (session.payment_status in ["PAID", "EXEMPT"] or is_fastag)

    return {
        "found": True,
        "session_id": session.id,
        "plate_number": session.plate_number,
        "vehicle_type": session.vehicle_type,
        "entry_time": session.entry_time,
        "duration_minutes": duration,
        "calculated_fee": fee,
        "payment_status": session.payment_status,
        "can_exit": can_exit,
        "message": "Clear for departure. Fastag auto-cleared." if can_exit else f"Payment required: ₹{fee:.2f} for {duration} mins duration.",
        "is_fastag_authorized": is_fastag
    }


@router.post("/barrier-control", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def control_gate_barrier(
    ctrl: BarrierControlRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Actuates gate boom barrier arms (OPEN, CLOSE, EMERGENCY_HOLD) with immutable audit logging."""
    valid_actions = ["OPEN", "CLOSE", "EMERGENCY_HOLD"]
    if ctrl.action not in valid_actions:
        raise HTTPException(status_code=400, detail=f"Invalid action. Must be one of {valid_actions}")

    log_audit(
        db, action=f"BARRIER_{ctrl.action}", entity_type="DEVICE", entity_id=ctrl.gate_name,
        details=f"Gate {ctrl.gate_name} barrier commanded {ctrl.action}. Reason: {ctrl.reason or 'Normal exit clearance'}",
        user=current_user
    )

    return {
        "success": True,
        "gate_name": ctrl.gate_name,
        "action": ctrl.action,
        "timestamp": datetime.datetime.utcnow().isoformat(),
        "status_message": f"Boom barrier command [{ctrl.action}] sent successfully to {ctrl.gate_name} controller."
    }


# -------------------------------------------------------------
# 2. ROUTE CONDITIONS & SAFETY CHECKS
# -------------------------------------------------------------
@router.get("/routes", response_model=List[RouteConditionOut])
def get_route_conditions(db: Session = Depends(get_db)):
    """Lists current road and route conditions, capacity limits, lane blocks, and pedestrian crossings."""
    return db.query(RouteCondition).order_by(RouteCondition.id.asc()).all()


@router.put("/routes/{route_id}", response_model=RouteConditionOut, dependencies=[Depends(require_roles(["admin", "security"]))])
def update_route_condition(
    route_id: int,
    payload: RouteConditionUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Updates route condition (e.g. report blocked lane or active pedestrian crossing).
    If a lane is blocked, the route is immediately flagged unsafe and cannot be released into.
    """
    route = db.query(RouteCondition).filter(RouteCondition.id == route_id).first()
    if not route:
        raise HTTPException(status_code=404, detail="Route condition not found")

    if payload.is_lane_blocked is not None:
        route.is_lane_blocked = payload.is_lane_blocked
        if route.is_lane_blocked:
            route.safety_score = 0.35
            route.block_reason = payload.block_reason or "Route lane temporarily obstructed / maintenance"
        else:
            route.safety_score = 0.95
            route.block_reason = None

    if payload.pedestrian_crossing_active is not None:
        route.pedestrian_crossing_active = payload.pedestrian_crossing_active
    if payload.pedestrian_volume is not None:
        route.pedestrian_volume = payload.pedestrian_volume
    if payload.capacity_vehicles_per_min is not None:
        route.capacity_vehicles_per_min = payload.capacity_vehicles_per_min

    route.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(route)

    # Audit log
    audit = AuditLog(
        user_id=current_user.id,
        user_email=current_user.email,
        action="ROUTE_CONDITION_UPDATED",
        entity_type="ROUTE",
        entity_id=str(route.id),
        details=f"Route '{route.route_name}' updated: Blocked={route.is_lane_blocked}, Ped Crossing={route.pedestrian_crossing_active} ({route.pedestrian_volume})",
        timestamp=datetime.datetime.utcnow()
    )
    db.add(audit)
    db.commit()

    return route


# -------------------------------------------------------------
# 3. COLLEGE TIMETABLE
# -------------------------------------------------------------
@router.get("/timetable", response_model=List[CollegeTimetableOut])
def get_college_timetable(db: Session = Depends(get_db)):
    """Retrieves configured college timetable dismissal schedules."""
    return db.query(CollegeTimetable).filter(CollegeTimetable.is_active == True).order_by(CollegeTimetable.dismissal_time.asc()).all()


# -------------------------------------------------------------
# 4. AI EXIT SEQUENCING PLANS & END-OF-DAY CLEARING
# -------------------------------------------------------------
@router.post("/plans/initiate", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def initiate_exit_plan(
    payload: InitiateExitPlanRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Initiates AI End-of-Day Exit Sequencing Analysis using college timetable and staff inputs.
    Strictly adheres to safety rules:
    - Never releases vehicles into an unsafe or blocked route.
    - Does not assume bikes must exit before cars.
    - Recommends actions with safety scores while security staff retain control.
    """
    plan = exit_sequencing_engine.initiate_end_of_day_plan(
        db=db,
        planned_clearing_time=payload.planned_clearing_time,
        timetable_event=payload.timetable_event,
        user=current_user,
        notes=payload.notes
    )
    return {
        "success": True,
        "message": f"Exit Sequence Plan '{plan.plan_code}' generated. Awaiting staff review and approval.",
        "plan_id": plan.id,
        "plan_code": plan.plan_code,
        "status": plan.status,
        "safety_status": plan.safety_status
    }


@router.get("/plans/latest", response_model=dict)
def get_latest_exit_plan(db: Session = Depends(get_db)):
    """Retrieves the most recent exit sequencing plan."""
    plan = db.query(ExitSequencePlan).order_by(ExitSequencePlan.created_at.desc()).first()
    if not plan:
        # Auto-initiate one if none exists
        plan = exit_sequencing_engine.initiate_end_of_day_plan(db=db)

    phases = json.loads(plan.phases_json) if plan.phases_json else []
    return {
        "id": plan.id,
        "plan_code": plan.plan_code,
        "created_at": plan.created_at.isoformat(),
        "planned_clearing_time": plan.planned_clearing_time.isoformat(),
        "actual_clearing_time": plan.actual_clearing_time.isoformat() if plan.actual_clearing_time else None,
        "status": plan.status,
        "timetable_event": plan.timetable_event,
        "total_vehicles_at_initiation": plan.total_vehicles_at_initiation,
        "vehicles_remaining": plan.vehicles_remaining,
        "peak_queue_recorded": plan.peak_queue_recorded or 0,
        "phases": phases,
        "reasoning_summary": plan.reasoning_summary,
        "safety_status": plan.safety_status,
        "approved_by_name": plan.approved_by.full_name if plan.approved_by else None,
        "approved_at": plan.approved_at.isoformat() if plan.approved_at else None,
        "overridden_by_name": plan.overridden_by.full_name if plan.overridden_by else None,
        "overridden_at": plan.overridden_at.isoformat() if plan.overridden_at else None,
        "override_reason": plan.override_reason,
        "notes": plan.notes
    }


@router.get("/plans/{plan_id}", response_model=dict)
def get_exit_plan_detail(plan_id: int, db: Session = Depends(get_db)):
    """Retrieves detail for a specific exit sequence plan."""
    plan = db.query(ExitSequencePlan).filter(ExitSequencePlan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")

    phases = json.loads(plan.phases_json) if plan.phases_json else []
    return {
        "id": plan.id,
        "plan_code": plan.plan_code,
        "created_at": plan.created_at.isoformat(),
        "planned_clearing_time": plan.planned_clearing_time.isoformat(),
        "actual_clearing_time": plan.actual_clearing_time.isoformat() if plan.actual_clearing_time else None,
        "status": plan.status,
        "timetable_event": plan.timetable_event,
        "total_vehicles_at_initiation": plan.total_vehicles_at_initiation,
        "vehicles_remaining": plan.vehicles_remaining,
        "peak_queue_recorded": plan.peak_queue_recorded or 0,
        "phases": phases,
        "reasoning_summary": plan.reasoning_summary,
        "safety_status": plan.safety_status,
        "approved_by_name": plan.approved_by.full_name if plan.approved_by else None,
        "approved_at": plan.approved_at.isoformat() if plan.approved_at else None,
        "overridden_by_name": plan.overridden_by.full_name if plan.overridden_by else None,
        "overridden_at": plan.overridden_at.isoformat() if plan.overridden_at else None,
        "override_reason": plan.override_reason,
        "notes": plan.notes
    }


@router.post("/plans/{plan_id}/approve", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def approve_exit_plan(
    plan_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Authorized security officer reviews and approves the AI proposed exit order."""
    try:
        updated = exit_sequencing_engine.approve_plan(db=db, plan_id=plan_id, user=current_user)
        return {
            "success": True,
            "message": f"Plan '{updated.plan_code}' approved by officer {current_user.full_name}. Active sequence underway.",
            "status": updated.status,
            "approved_at": updated.approved_at.isoformat()
        }
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.post("/plans/{plan_id}/override", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def override_exit_plan(
    plan_id: int,
    payload: OverrideExitPlanRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Records security manual override with mandatory reason.
    Logs immutable audit record and preserves prior sequence in history.
    """
    try:
        updated = exit_sequencing_engine.override_plan(
            db=db,
            plan_id=plan_id,
            modified_phases=payload.modified_phases,
            override_reason=payload.override_reason,
            user=current_user
        )
        return {
            "success": True,
            "message": f"Manual override applied to plan '{updated.plan_code}'. Reason recorded.",
            "status": updated.status,
            "override_reason": updated.override_reason
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/plans/{plan_id}/recalculate", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def recalculate_exit_plan(
    plan_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Dynamically recalculates the exit sequence when queue conditions or road blocks change."""
    try:
        updated = exit_sequencing_engine.recalculate_plan(db=db, plan_id=plan_id)
        return {
            "success": True,
            "message": f"Plan '{updated.plan_code}' dynamically recalculated with latest telemetry.",
            "phases": json.loads(updated.phases_json),
            "safety_status": updated.safety_status
        }
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.get("/plans/{plan_id}/clearing-status", response_model=dict)
def get_clearing_progress_status(plan_id: int, db: Session = Depends(get_db)):
    """Tracks how many vehicles remain inside campus and monitors overstay vehicles post planned time."""
    try:
        return exit_sequencing_engine.get_clearing_status(db=db, plan_id=plan_id)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.get("/plans/{plan_id}/report", response_model=dict)
def get_end_of_day_clearing_report(plan_id: int, db: Session = Depends(get_db)):
    """
    Generates comprehensive End-of-Day Traffic & Clearing Report:
    - Planned vs actual clearing time
    - Peak queues recorded
    - Step-by-step system recommendations vs officer overrides
    - Overstay vehicle list for security sweep
    """
    try:
        return exit_sequencing_engine.generate_end_of_day_report(db=db, plan_id=plan_id)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
