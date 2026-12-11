from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List, Optional

from backend.app.database import get_db
from backend.app.models.models import User
from backend.app.schemas.schemas import UserOut, UserCreate, UserUpdate
from backend.app.api.deps import (
    get_current_user, require_roles, get_password_hash, log_audit
)

router = APIRouter(prefix="/users", tags=["User & Role Management"])

@router.get("", response_model=List[UserOut], dependencies=[Depends(require_roles(["admin", "security"]))])
def get_users(
    role: Optional[str] = None,
    db: Session = Depends(get_db)
):
    query = db.query(User)
    if role and role != "ALL":
        query = query.filter(User.role == role)
    return query.order_by(User.id.asc()).all()

@router.post("", response_model=UserOut, dependencies=[Depends(require_roles(["admin"]))])
def create_user(
    user_in: UserCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    existing = db.query(User).filter(User.email == user_in.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="User with this email already exists")

    new_user = User(
        email=user_in.email,
        hashed_password=get_password_hash(user_in.password),
        full_name=user_in.full_name,
        role=user_in.role,
        department=user_in.department,
        vehicle_number=user_in.vehicle_number,
        phone_number=user_in.phone_number,
        is_active=user_in.is_active
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    log_audit(
        db, action="USER_CREATED", entity_type="USER", entity_id=new_user.id,
        details=f"Admin created user {new_user.email} with role {new_user.role}",
        user=current_user
    )

    return new_user

@router.put("/{user_id}", response_model=UserOut, dependencies=[Depends(require_roles(["admin"]))])
def update_user(
    user_id: int,
    user_update: UserUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if user_update.full_name is not None:
        user.full_name = user_update.full_name
    if user_update.role is not None:
        user.role = user_update.role
    if user_update.department is not None:
        user.department = user_update.department
    if user_update.vehicle_number is not None:
        user.vehicle_number = user_update.vehicle_number
    if user_update.phone_number is not None:
        user.phone_number = user_update.phone_number
    if user_update.is_active is not None:
        user.is_active = user_update.is_active
    if user_update.password:
        user.hashed_password = get_password_hash(user_update.password)

    db.commit()
    db.refresh(user)

    log_audit(
        db, action="USER_UPDATED", entity_type="USER", entity_id=user.id,
        details=f"Admin updated user {user.email}",
        user=current_user
    )

    return user

@router.delete("/{user_id}", response_model=dict, dependencies=[Depends(require_roles(["admin"]))])
def deactivate_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot deactivate your own administrator account")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user.is_active = False
    db.commit()

    log_audit(
        db, action="USER_DEACTIVATED", entity_type="USER", entity_id=user.id,
        details=f"Admin deactivated user {user.email}",
        user=current_user
    )

    return {"success": True, "message": f"User {user.email} has been deactivated"}
