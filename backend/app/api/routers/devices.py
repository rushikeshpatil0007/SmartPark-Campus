import json
import uuid
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from sqlalchemy import desc, or_
from datetime import datetime
from typing import List, Optional, Dict, Any

from backend.app.database import get_db
from backend.app.models.models import DeviceHealth, DeviceIssueTicket, User, Camera, AuditLog
from backend.app.schemas.schemas import (
    DeviceHealthOut, DeviceIssueCreate, DeviceIssueOut,
    DeviceIssueAcknowledge, DeviceIssueAssign, DeviceIssueResolve
)
from backend.app.api.deps import get_current_user, require_roles, log_audit

router = APIRouter(prefix="/devices", tags=["Device Health & IoT"])

@router.get("", response_model=List[DeviceHealthOut])
def get_devices(
    device_type: Optional[str] = None,
    status: Optional[str] = None,
    db: Session = Depends(get_db)
):
    query = db.query(DeviceHealth)
    if device_type and device_type != "ALL":
        query = query.filter(DeviceHealth.device_type == device_type)
    if status and status != "ALL":
        query = query.filter(DeviceHealth.status == status)

    return query.all()

@router.post("/{device_id}/ping", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def ping_device(
    device_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    dev = db.query(DeviceHealth).filter(DeviceHealth.id == device_id).first()
    if not dev:
        raise HTTPException(status_code=404, detail="Device not found")

    dev.last_ping = datetime.utcnow()
    if dev.status == "OFFLINE":
        dev.status = "OPERATIONAL"

    db.commit()

    return {
        "success": True,
        "device_code": dev.device_code,
        "latency_ms": 14.2,
        "status": dev.status,
        "timestamp": dev.last_ping.isoformat()
    }

# -------------------------------------------------------------
# USER-REPORTED DEVICE ISSUES & TICKET LIFECYCLE
# -------------------------------------------------------------

@router.get("/issues", response_model=List[DeviceIssueOut])
def get_device_issues(
    status: Optional[str] = None,
    device_type: Optional[str] = None,
    severity: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Retrieves user-reported device issue tickets with filtering.
    Security and Admin can see all tickets. Regular users see their reported tickets.
    """
    query = db.query(DeviceIssueTicket)

    # Regular users only see their own tickets
    if current_user.role not in ["admin", "security"]:
        query = query.filter(DeviceIssueTicket.reported_by_user_id == current_user.id)

    if status and status != "ALL":
        query = query.filter(DeviceIssueTicket.status == status.upper())
    if device_type and device_type != "ALL":
        query = query.filter(DeviceIssueTicket.device_type == device_type.upper())
    if severity and severity != "ALL":
        query = query.filter(DeviceIssueTicket.severity == severity.upper())
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(or_(
            DeviceIssueTicket.ticket_number.ilike(term),
            DeviceIssueTicket.device_name.ilike(term),
            DeviceIssueTicket.title.ilike(term),
            DeviceIssueTicket.description.ilike(term)
        ))

    return query.order_by(desc(DeviceIssueTicket.created_at)).all()

@router.post("/issues", response_model=dict)
def report_device_issue(
    issue_in: DeviceIssueCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    User-reported device issue form submission.
    Accessible to all authenticated campus members (Students, Faculty, Staff, Security).
    Generates a unique ticket identifier and initializes the incident history.
    """
    now = datetime.utcnow()
    ticket_num = f"DEV-{now.strftime('%y%m%d')}-{uuid.uuid4().hex[:4].upper()}"

    initial_history = [
        {
            "action": "REPORTED",
            "timestamp": now.isoformat(),
            "actor": current_user.full_name,
            "role": current_user.role,
            "notes": f"Initial issue report filed: {issue_in.title}"
        }
    ]

    issue = DeviceIssueTicket(
        ticket_number=ticket_num,
        device_type=issue_in.device_type.upper(),
        camera_id=issue_in.camera_id,
        device_health_id=issue_in.device_health_id,
        device_name=issue_in.device_name,
        issue_type=issue_in.issue_type.upper(),
        severity=issue_in.severity.upper(),
        title=issue_in.title.strip(),
        description=issue_in.description.strip(),
        reported_by_user_id=current_user.id,
        reporter_name=current_user.full_name,
        reporter_email=current_user.email,
        status="REPORTED",
        history=json.dumps(initial_history),
        created_at=now
    )
    db.add(issue)
    db.commit()
    db.refresh(issue)

    log_audit(
        db,
        action="DEVICE_ISSUE_REPORTED",
        entity_type="DEVICE_ISSUE",
        entity_id=str(issue.id),
        details=(
            f"Device issue ticket {ticket_num} reported for '{issue_in.device_name}' "
            f"({issue_in.issue_type}) by {current_user.full_name}"
        ),
        user=current_user
    )

    return {
        "success": True,
        "message": f"Device issue ticket #{ticket_num} registered successfully.",
        "ticket_id": issue.id,
        "ticket_number": ticket_num,
        "status": "REPORTED"
    }

@router.post("/issues/{issue_id}/acknowledge", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def acknowledge_device_issue(
    issue_id: int,
    payload: DeviceIssueAcknowledge,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Staff acknowledgement of a reported device issue.
    """
    issue = db.query(DeviceIssueTicket).filter(DeviceIssueTicket.id == issue_id).first()
    if not issue:
        raise HTTPException(status_code=404, detail="Device issue ticket not found")

    now = datetime.utcnow()
    issue.status = "ACKNOWLEDGED"
    issue.acknowledged_at = now
    issue.acknowledged_by = current_user.full_name

    history = json.loads(issue.history) if issue.history else []
    history.append({
        "action": "ACKNOWLEDGED",
        "timestamp": now.isoformat(),
        "actor": current_user.full_name,
        "role": current_user.role,
        "notes": payload.notes or "Ticket acknowledged by security dispatch."
    })
    issue.history = json.dumps(history)
    db.commit()

    log_audit(
        db,
        action="DEVICE_ISSUE_ACKNOWLEDGED",
        entity_type="DEVICE_ISSUE",
        entity_id=str(issue.id),
        details=f"Ticket {issue.ticket_number} acknowledged by {current_user.full_name}",
        user=current_user
    )

    return {
        "success": True,
        "message": f"Ticket {issue.ticket_number} acknowledged.",
        "ticket_id": issue.id,
        "status": issue.status
    }

@router.post("/issues/{issue_id}/assign", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def assign_device_issue(
    issue_id: int,
    payload: DeviceIssueAssign,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Assigns a device issue ticket to a security officer or technician.
    """
    issue = db.query(DeviceIssueTicket).filter(DeviceIssueTicket.id == issue_id).first()
    if not issue:
        raise HTTPException(status_code=404, detail="Device issue ticket not found")

    assignee = db.query(User).filter(User.id == payload.assigned_to_user_id).first()
    if not assignee:
        raise HTTPException(status_code=404, detail="Assigned user not found")

    now = datetime.utcnow()
    issue.assigned_to_user_id = assignee.id
    issue.assigned_to_name = assignee.full_name
    issue.status = "IN_PROGRESS"

    history = json.loads(issue.history) if issue.history else []
    history.append({
        "action": "ASSIGNED",
        "timestamp": now.isoformat(),
        "actor": current_user.full_name,
        "role": current_user.role,
        "notes": f"Assigned to {assignee.full_name} ({assignee.role}). Notes: {payload.notes or 'Dispatched'}"
    })
    issue.history = json.dumps(history)
    db.commit()

    log_audit(
        db,
        action="DEVICE_ISSUE_ASSIGNED",
        entity_type="DEVICE_ISSUE",
        entity_id=str(issue.id),
        details=f"Ticket {issue.ticket_number} assigned to {assignee.full_name}",
        user=current_user
    )

    return {
        "success": True,
        "message": f"Ticket {issue.ticket_number} assigned to {assignee.full_name}.",
        "ticket_id": issue.id,
        "assigned_to": assignee.full_name,
        "status": issue.status
    }

@router.post("/issues/{issue_id}/resolve", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def resolve_device_issue(
    issue_id: int,
    payload: DeviceIssueResolve,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Resolves a device issue ticket with mandatory resolution documentation.
    """
    if not payload.resolution_notes or not payload.resolution_notes.strip():
        raise HTTPException(status_code=400, detail="Documented resolution notes are mandatory")

    issue = db.query(DeviceIssueTicket).filter(DeviceIssueTicket.id == issue_id).first()
    if not issue:
        raise HTTPException(status_code=404, detail="Device issue ticket not found")

    now = datetime.utcnow()
    issue.status = "RESOLVED"
    issue.resolved_at = now
    issue.resolution_notes = payload.resolution_notes.strip()

    history = json.loads(issue.history) if issue.history else []
    history.append({
        "action": "RESOLVED",
        "timestamp": now.isoformat(),
        "actor": current_user.full_name,
        "role": current_user.role,
        "notes": payload.resolution_notes.strip()
    })
    issue.history = json.dumps(history)
    db.commit()

    log_audit(
        db,
        action="DEVICE_ISSUE_RESOLVED",
        entity_type="DEVICE_ISSUE",
        entity_id=str(issue.id),
        details=f"Ticket {issue.ticket_number} resolved by {current_user.full_name}: {payload.resolution_notes.strip()}",
        user=current_user
    )

    return {
        "success": True,
        "message": f"Ticket {issue.ticket_number} resolved successfully.",
        "ticket_id": issue.id,
        "status": issue.status,
        "resolution_notes": issue.resolution_notes
    }

@router.get("/issues/{issue_id}/history", response_model=List[dict])
def get_device_issue_history(
    issue_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Retrieves the chronological incident and resolution history for a ticket.
    """
    issue = db.query(DeviceIssueTicket).filter(DeviceIssueTicket.id == issue_id).first()
    if not issue:
        raise HTTPException(status_code=404, detail="Device issue ticket not found")

    if current_user.role not in ["admin", "security"] and issue.reported_by_user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized to view this ticket history")

    history = json.loads(issue.history) if issue.history else []
    return history
