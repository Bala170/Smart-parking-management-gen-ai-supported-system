from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.rate_limit import rate_limit
from app.core.security import create_access_token, hash_password, verify_password
from app.deps import get_current_user
from app.models.user import User
from app.schemas.user import LoginResponse, PasswordChange, UserCreate, UserResponse, UserUpdate
from app.services.audit import log_event
from app.services.notify import notify

router = APIRouter()


@router.post("/register", response_model=LoginResponse, status_code=201,
             dependencies=[Depends(rate_limit("register", 10, 3600))])
def register(user_in: UserCreate, request: Request, db: Session = Depends(get_db)):
    email = user_in.email.lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(400, "An account with this email already exists")
    # Public registration always creates a driver account; admins are promoted by an admin.
    user = User(email=email, full_name=user_in.full_name.strip(), phone=user_in.phone,
                hashed_password=hash_password(user_in.password), role="user", is_active=True)
    db.add(user)
    db.flush()
    log_event(db, "USER_REGISTERED", action="REGISTER", user_id=user.id, request=request,
              gate_node="Web Portal", details=f"Account created for {email}")
    notify(db, user.id, "Welcome to Parkwise", "Register a vehicle to start parking.", "System", "success")
    db.commit()
    db.refresh(user)
    return {"access_token": create_access_token(user.email, user.role), "user": user}


@router.post("/login", response_model=LoginResponse, dependencies=[Depends(rate_limit("login", 10, 60))])
def login(request: Request, form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == form_data.username.strip().lower()).first()
    if not user or not verify_password(form_data.password, user.hashed_password):
        log_event(db, "LOGIN_FAILED", action="AUTH_LOGIN", status="FAILED", user_id=user.id if user else None,
                  request=request, gate_node="Web Portal", details=f"Failed login for {form_data.username}",
                  commit=True)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")
    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account has been disabled")
    log_event(db, "LOGIN_SUCCESS", action="AUTH_LOGIN", user_id=user.id, request=request,
              gate_node="Web Portal", details=f"{user.role} login", commit=True)
    return {"access_token": create_access_token(user.email, user.role), "user": user}


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.patch("/me", response_model=UserResponse)
def update_me(data: UserUpdate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    for field, value in data.model_dump(exclude_unset=True).items():
        if value is not None:
            setattr(current_user, field, value)
    db.commit()
    db.refresh(current_user)
    return current_user


@router.post("/change-password")
def change_password(data: PasswordChange, request: Request, db: Session = Depends(get_db),
                    current_user: User = Depends(get_current_user)):
    if not verify_password(data.current_password, current_user.hashed_password):
        raise HTTPException(400, "Current password is incorrect")
    current_user.hashed_password = hash_password(data.new_password)
    log_event(db, "PASSWORD_CHANGED", action="AUTH_PASSWORD", user_id=current_user.id, request=request,
              gate_node="Web Portal")
    db.commit()
    return {"success": True}
