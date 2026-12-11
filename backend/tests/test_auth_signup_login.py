"""
Test Registration, Login, Hashing, Validation, and Persistence End-to-End
"""
import sys
import os
sys.path.insert(0, os.path.abspath("."))

from backend.app.database import SessionLocal
from backend.app.models.models import User
from backend.app.schemas.schemas import UserCreate, UserLogin
from backend.app.api.routers.auth import register_user, login_json
from fastapi import HTTPException

def test_signup_and_login_flow():
    db = SessionLocal()
    test_email = "test.student99@campus.edu"
    test_password = "SecurePassword@123"

    print("Testing signup and persistent authentication...")

    # Cleanup if exists
    existing = db.query(User).filter(User.email == test_email).first()
    if existing:
        db.delete(existing)
        db.commit()

    # 1. Test Registration
    signup_data = UserCreate(
        email=test_email,
        password=test_password,
        full_name="Priya Patel",
        role="student",
        department="Information Science",
        vehicle_number="KA04XY9999",
        phone_number="+91 99887 76655"
    )

    reg_result = register_user(signup_data, db)
    assert "access_token" in reg_result
    assert reg_result["user"]["email"] == test_email
    assert reg_result["user"]["role"] == "student"
    print("[PASS] 1. User registration succeeded with immediate JWT issuance.")

    # 2. Test DB Persistence & Password Hashing
    db_user = db.query(User).filter(User.email == test_email).first()
    assert db_user is not None
    assert db_user.hashed_password != test_password
    assert db_user.hashed_password.startswith("$2b$")  # bcrypt hash
    print("[PASS] 2. User successfully persisted in database with bcrypt hashed password.")

    # 3. Test Duplicate Email Rejection
    try:
        register_user(signup_data, db)
        assert False, "Duplicate registration should have raised HTTPException"
    except HTTPException as e:
        assert e.status_code == 400
        print("[PASS] 3. Duplicate email properly rejected with HTTP 400.")

    # 4. Test Login with Correct Credentials
    login_data = UserLogin(email=test_email, password=test_password)
    login_result = login_json(login_data, db)
    assert "access_token" in login_result
    assert login_result["user"]["email"] == test_email
    print("[PASS] 4. User login with valid credentials succeeded.")

    # 5. Test Login with Incorrect Password
    bad_login = UserLogin(email=test_email, password="WrongPassword999")
    try:
        login_json(bad_login, db)
        assert False, "Invalid password should have raised HTTPException"
    except HTTPException as e:
        assert e.status_code == 401
        print("[PASS] 5. Invalid credentials properly rejected with HTTP 401.")

    print("\nALL AUTHENTICATION & PERSISTENCE TESTS PASSED! [OK]")

if __name__ == "__main__":
    test_signup_and_login_flow()
