from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import desc, or_
from typing import List, Optional, Dict, Any
from datetime import datetime
import uuid

from backend.app.database import get_db
from backend.app.models.models import AssistanceTicket, User, VehicleSession, AuditLog
from backend.app.schemas.schemas import (
    AssistanceTicketCreate, AssistanceTicketUpdate, AssistanceTicketOut,
    ContactOwnerRequest, VehicleLocationSearchRequest, VehicleLocationSearchResult
)
from backend.app.api.deps import get_current_user, require_roles, log_audit

router = APIRouter(prefix="/assistance", tags=["Lost Vehicle & Key Assistance"])


@router.post("/search-location", response_model=VehicleLocationSearchResult)
def search_vehicle_location(
    req: VehicleLocationSearchRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Searches authorized parking session records for a vehicle's last verified parking zone.
    STRICT PRIVACY RULES:
    - Regular users can only search their own registered vehicle plate.
    - Security and Admin officers are authorized to search any vehicle.
    - An immutable AuditLog is written for every sensitive lookup.
    - CCTV footage is never exposed to unauthorized users.
    - Explicitly clarifies that CCTV cannot identify a lost physical key.
    """
    clean_plate = req.plate_number.strip().upper().replace(" ", "")
    is_staff = current_user.role in ["admin", "security"]

    # Authorization verification
    if not is_staff:
        user_reg_plate = (current_user.vehicle_number or "").strip().upper().replace(" ", "")
        # Check if searching own registered vehicle
        if clean_plate != user_reg_plate:
            # Also check if user has an existing ticket for this plate
            has_ticket = db.query(AssistanceTicket).filter(
                AssistanceTicket.reporter_user_id == current_user.id,
                AssistanceTicket.plate_number == clean_plate
            ).first()
            if not has_ticket:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Privacy Violation: You are only authorized to look up location records for your own registered vehicle."
                )

    # Search active or most recent session
    session = db.query(VehicleSession).filter(
        VehicleSession.plate_number == clean_plate
    ).order_by(desc(VehicleSession.entry_time)).first()

    # Log sensitive search audit
    log_audit(
        db,
        action="VEHICLE_LOCATION_LOOKUP",
        entity_type="SESSION",
        entity_id=str(session.id) if session else clean_plate,
        details=f"Location search for plate '{clean_plate}' conducted by {current_user.full_name} ({current_user.role})",
        user=current_user
    )

    if not session:
        return VehicleLocationSearchResult(
            found=False,
            plate_number=clean_plate,
            session_status="NO_RECORD_FOUND"
        )

    zone_name = session.zone.name if session.zone else "Unassigned Area"
    slot_num = session.slot.slot_number if session.slot else "General Bay"

    return VehicleLocationSearchResult(
        found=True,
        plate_number=clean_plate,
        last_verified_zone=zone_name,
        last_verified_slot=slot_num,
        entry_time=session.entry_time,
        entry_gate=session.entry_gate,
        session_status=session.status,
        cctv_restricted_notice="CCTV footage and raw video streams are restricted to authorized security personnel per campus privacy policy. Physical keys cannot be identified or tracked by CCTV cameras."
    )


@router.post("/tickets", response_model=dict)
def create_assistance_ticket(
    ticket_in: AssistanceTicketCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Creates an assistance ticket for Lost Key, Forgotten Parking Location, Vehicle Not Found, or Other issues.
    Requires authenticated user. Automatically checks parking records to attach last verified parking zone.
    """
    clean_plate = ticket_in.plate_number.strip().upper().replace(" ", "") if ticket_in.plate_number else None
    
    # Auto-detect last verified zone from active session if plate provided
    last_zone = None
    last_slot = None
    if clean_plate:
        active_sess = db.query(VehicleSession).filter(
            VehicleSession.plate_number == clean_plate,
            VehicleSession.status == "ACTIVE"
        ).order_by(desc(VehicleSession.entry_time)).first()

        if active_sess:
            last_zone = active_sess.zone.name if active_sess.zone else None
            last_slot = active_sess.slot.slot_number if active_sess.slot else None

    # Pick an available security officer for initial assignment
    officer = db.query(User).filter(User.role == "security", User.is_active == True).first()

    now = datetime.utcnow()
    ticket_number = f"TCK-{now.strftime('%y%m%d')}-{uuid.uuid4().hex[:4].upper()}"

    ticket = AssistanceTicket(
        ticket_number=ticket_number,
        ticket_type=ticket_in.ticket_type,
        reporter_name=ticket_in.reporter_name or current_user.full_name,
        reporter_phone=ticket_in.reporter_phone or (current_user.phone_number or "+91 90000 00000"),
        reporter_role=ticket_in.reporter_role or current_user.role.upper(),
        reporter_user_id=current_user.id,
        plate_number=clean_plate,
        description=ticket_in.description or ticket_in.vehicle_description,
        vehicle_description=ticket_in.vehicle_description,
        location_details=ticket_in.location_details,
        attachment_url=ticket_in.attachment_url,
        last_verified_zone=last_zone,
        last_verified_slot=last_slot,
        priority=ticket_in.priority,
        status="OPEN",
        assigned_officer_id=officer.id if officer else None,
        notes=ticket_in.notes,
        created_at=now
    )
    db.add(ticket)
    db.commit()
    db.refresh(ticket)

    log_audit(
        db,
        action="ASSISTANCE_TICKET_CREATED",
        entity_type="TICKET",
        entity_id=str(ticket.id),
        details=f"Assistance ticket {ticket_number} created for {ticket.ticket_type} by {current_user.full_name}",
        user=current_user
    )

    return {
        "success": True,
        "message": f"Assistance ticket {ticket_number} registered successfully. Campus security has been assigned.",
        "ticket_id": ticket.id,
        "ticket_number": ticket_number,
        "assigned_officer": officer.full_name if officer else "Security Desk",
        "last_verified_zone": last_zone
    }


@router.get("/tickets", response_model=List[AssistanceTicketOut])
def get_assistance_tickets(
    status: Optional[str] = None,
    ticket_type: Optional[str] = None,
    priority: Optional[str] = None,
    my_tickets_only: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Lists assistance tickets.
    Students/faculty only see their own tickets unless authorized security/admin staff.
    """
    is_staff = current_user.role in ["admin", "security"]
    query = db.query(AssistanceTicket)

    if not is_staff or my_tickets_only:
        query = query.filter(AssistanceTicket.reporter_user_id == current_user.id)

    if status and status != "ALL":
        query = query.filter(AssistanceTicket.status == status)
    if ticket_type and ticket_type != "ALL":
        query = query.filter(AssistanceTicket.ticket_type == ticket_type)
    if priority and priority != "ALL":
        query = query.filter(AssistanceTicket.priority == priority)

    tickets = query.order_by(desc(AssistanceTicket.created_at)).all()
    results = []
    for t in tickets:
        results.append({
            "id": t.id,
            "ticket_number": t.ticket_number,
            "ticket_type": t.ticket_type,
            "reporter_name": t.reporter_name,
            "reporter_phone": t.reporter_phone,
            "reporter_role": t.reporter_role,
            "reporter_user_id": t.reporter_user_id,
            "plate_number": t.plate_number,
            "description": t.description,
            "vehicle_description": t.vehicle_description,
            "location_details": t.location_details,
            "attachment_url": t.attachment_url,
            "last_verified_zone": t.last_verified_zone,
            "last_verified_slot": t.last_verified_slot,
            "priority": t.priority,
            "status": t.status,
            "assigned_officer_id": t.assigned_officer_id,
            "assigned_officer_name": t.assigned_officer.full_name if t.assigned_officer else None,
            "notes": t.notes,
            "resolution_summary": t.resolution_summary,
            "contact_log": t.contact_log,
            "created_at": t.created_at,
            "resolved_at": t.resolved_at
        })
    return results


@router.put("/tickets/{ticket_id}", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def update_assistance_ticket(
    ticket_id: int,
    ticket_update: AssistanceTicketUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Updates assistance ticket status, assigned staff, and resolution notes."""
    ticket = db.query(AssistanceTicket).filter(AssistanceTicket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    old_status = ticket.status
    if ticket_update.status:
        ticket.status = ticket_update.status
        if ticket_update.status == "RESOLVED":
            ticket.resolved_at = datetime.utcnow()

    if ticket_update.priority:
        ticket.priority = ticket_update.priority
    if ticket_update.assigned_officer_id:
        ticket.assigned_officer_id = ticket_update.assigned_officer_id
    if ticket_update.notes:
        ticket.notes = ticket_update.notes
    if ticket_update.resolution_summary:
        ticket.resolution_summary = ticket_update.resolution_summary

    db.commit()

    log_audit(
        db,
        action="ASSISTANCE_TICKET_UPDATED",
        entity_type="TICKET",
        entity_id=str(ticket.id),
        details=f"Ticket {ticket.ticket_number} status changed from {old_status} to {ticket.status} by {current_user.full_name}",
        user=current_user
    )

    return {
        "success": True,
        "message": f"Ticket {ticket.ticket_number} updated to {ticket.status}.",
        "ticket_id": ticket.id,
        "status": ticket.status
    }


@router.post("/tickets/{ticket_id}/contact-owner", response_model=dict, dependencies=[Depends(require_roles(["admin", "security"]))])
def contact_verified_owner(
    ticket_id: int,
    payload: ContactOwnerRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Security officer action to contact the verified vehicle owner.
    Looks up verified contact details and logs contact dispatch to audit history.
    """
    ticket = db.query(AssistanceTicket).filter(AssistanceTicket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    # Locate registered owner from User database or reporter details
    owner = None
    if ticket.plate_number:
        owner = db.query(User).filter(
            User.vehicle_number.ilike(f"%{ticket.plate_number}%")
        ).first()

    contact_name = owner.full_name if owner else ticket.reporter_name
    contact_phone = owner.phone_number if owner and owner.phone_number else ticket.reporter_phone
    contact_email = owner.email if owner else "unregistered_visitor"

    now_str = datetime.utcnow().strftime("%Y-%m-%d %H:%M")
    log_entry = (
        f"[{now_str}] Contacted {contact_name} ({contact_phone}) via {payload.channel} "
        f"by Officer {current_user.full_name}: {payload.notes}"
    )

    ticket.contact_log = (ticket.contact_log + "\n" + log_entry) if ticket.contact_log else log_entry
    db.commit()

    log_audit(
        db,
        action="OWNER_CONTACTED",
        entity_type="TICKET",
        entity_id=str(ticket.id),
        details=f"Officer {current_user.full_name} contacted {contact_name} ({ticket.plate_number}) via {payload.channel}",
        user=current_user
    )

    return {
        "success": True,
        "message": f"Contact logged successfully with {contact_name}.",
        "contact_target": {
            "name": contact_name,
            "phone": contact_phone,
            "email": contact_email
        },
        "log_entry": log_entry
    }
