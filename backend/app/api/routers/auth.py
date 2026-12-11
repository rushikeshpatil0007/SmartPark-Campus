from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from datetime import timedelta

from backend.app.database import get_db
from backend.app.models.models import User
from backend.app.schemas.schemas import Token, UserLogin, UserOut, UserCreate
from backend.app.api.deps import (
    verify_password, get_password_hash, create_access_token, get_current_user, log_audit
)
from backend.app.config import settings

router = APIRouter(prefix="/auth", tags=["Authentication"])

@router.post("/token", response_model=Token)
def login_for_access_token(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db)
):
    user = db.query(User).filter(User.email == form_data.username).first()
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(status_code=400, detail="Account is deactivated")

    access_token_expires = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user.email, "role": user.role, "id": user.id},
        expires_delta=access_token_expires
    )
    
    log_audit(db, action="USER_LOGIN", entity_type="USER", entity_id=user.id, details=f"User {user.email} logged in", user=user)

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": user.role,
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "department": user.department,
            "vehicle_number": user.vehicle_number
        }
    }

@router.post("/login", response_model=Token)
def login_json(
    credentials: UserLogin,
    db: Session = Depends(get_db)
):
    user = db.query(User).filter(User.email == credentials.email).first()
    if not user or not verify_password(credentials.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password"
        )
    if not user.is_active:
        raise HTTPException(status_code=400, detail="Account is deactivated")

    access_token_expires = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user.email, "role": user.role, "id": user.id},
        expires_delta=access_token_expires
    )

    log_audit(db, action="USER_LOGIN", entity_type="USER", entity_id=user.id, details=f"User {user.email} logged in", user=user)

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": user.role,
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "department": user.department,
            "vehicle_number": user.vehicle_number
        }
    }

@router.post("/register", response_model=Token, status_code=status.HTTP_201_CREATED)
@router.post("/signup", response_model=Token, status_code=status.HTTP_201_CREATED)
def register_user(
    user_in: UserCreate,
    db: Session = Depends(get_db)
):
    # Normalize email
    clean_email = user_in.email.strip().lower()
    
    # Check if account already exists
    existing_user = db.query(User).filter(User.email == clean_email).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this email address already exists. Please sign in instead."
        )

    # Password validation
    if len(user_in.password.strip()) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 6 characters long."
        )

    # Default allowed self-registration roles
    allowed_roles = ["student", "faculty"]
    user_role = user_in.role.lower() if user_in.role else "student"
    if user_role not in allowed_roles:
        user_role = "student"

    # Create new persistent user
    new_user = User(
        email=clean_email,
        hashed_password=get_password_hash(user_in.password.strip()),
        full_name=user_in.full_name.strip(),
        role=user_role,
        department=user_in.department.strip() if user_in.department else "General Campus",
        vehicle_number=user_in.vehicle_number.strip().upper() if user_in.vehicle_number else None,
        phone_number=user_in.phone_number.strip() if user_in.phone_number else None,
        is_active=True
    )
    
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    # Issue access token immediately for smooth signup experience
    access_token_expires = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": new_user.email, "role": new_user.role, "id": new_user.id},
        expires_delta=access_token_expires
    )

    log_audit(
        db,
        action="USER_REGISTERED",
        entity_type="USER",
        entity_id=new_user.id,
        details=f"New user registered: {new_user.email} ({new_user.role})",
        user=new_user
    )

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": new_user.role,
        "user": {
            "id": new_user.id,
            "email": new_user.email,
            "full_name": new_user.full_name,
            "role": new_user.role,
            "department": new_user.department,
            "vehicle_number": new_user.vehicle_number
        }
    }

@router.get("/me", response_model=UserOut)
def read_users_me(current_user: User = Depends(get_current_user)):
    return current_user
