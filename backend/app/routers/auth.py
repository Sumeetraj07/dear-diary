from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.deps import get_current_user
from app.core.errors import bad_request, conflict, unauthorized
from app.core.realtime import notification_hub
from app.core.security import (
    create_access_token,
    ensure_utc_iso,
    generate_opaque_token,
    hash_opaque_token,
    hash_password,
    normalize_username,
    validate_username_format,
    verify_password,
)
from app.core.storage import get_authorized_media_url
from app.database import get_db
from app.models import (
    InviteLink,
    LocalCredential,
    Notification,
    PasswordResetToken,
    Profile,
    utcnow,
)
from app.schemas.auth import (
    AuthResponse,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    ProfileCompleteRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UsernameCheckResponse,
    UserMeResponse,
)
from app.schemas.common import MessageResponse

router = APIRouter(prefix="/auth", tags=["authentication"])


def _serialize_me(profile: Profile) -> UserMeResponse:
    avatar_url = (
        get_authorized_media_url(
            storage_path=profile.avatar_path,
            viewer_id=profile.id,
            content_type="avatar",
            content_id=profile.id,
        )
        if profile.avatar_path
        else None
    )
    return UserMeResponse(
        id=profile.id,
        username=profile.username,
        display_name=profile.display_name,
        email=profile.email,
        avatar_url=avatar_url,
        bio=profile.bio,
        friends_only_sharing=profile.friends_only_sharing,
        created_at=ensure_utc_iso(profile.created_at) or "",
    )


def _consume_invite_token(db: Session, invite_token: str | None, new_profile: Profile) -> None:
    if not invite_token:
        return
    invite = db.execute(
        select(InviteLink).where(InviteLink.token == invite_token.strip())
    ).scalar_one_or_none()
    if not invite or invite.used_by is not None:
        return
    exp = invite.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < utcnow():
        return
    if invite.inviter_id == new_profile.id:
        return
    invite.used_by = new_profile.id
    invite.used_at = utcnow()
    notif = Notification(
        recipient_id=invite.inviter_id,
        sender_id=new_profile.id,
        notification_type="invite_accepted",
        title=f"@{new_profile.username} joined via your invite!",
        message="Send them a friend request to connect and share stories.",
        related_content_type="profile",
        related_content_id=new_profile.id,
    )
    db.add(notif)
    db.flush()
    notification_hub.publish(
        invite.inviter_id,
        "notification",
        {"id": notif.id, "notification_type": notif.notification_type, "title": notif.title},
    )


@router.get("/config")
def get_public_config():
    settings = get_settings()
    return {
        "app_name": settings.app_name,
        "auth_backend": settings.auth_backend,
        "storage_backend": settings.storage_backend,
        "max_upload_size_mb": settings.max_upload_size_mb,
    }


@router.get("/check-username", response_model=UsernameCheckResponse)
def check_username(
    username: str = Query(..., min_length=1, max_length=30),
    db: Session = Depends(get_db),
):
    normalized = normalize_username(username)
    valid, reason = validate_username_format(normalized)
    if not valid:
        return UsernameCheckResponse(username=normalized, available=False, reason=reason)
    existing = db.execute(
        select(Profile.id).where(func.lower(Profile.username) == normalized)
    ).scalar_one_or_none()
    if existing is not None:
        return UsernameCheckResponse(
            username=normalized,
            available=False,
            reason="This username is already taken.",
        )
    return UsernameCheckResponse(username=normalized, available=True, reason=None)


@router.post("/register", response_model=AuthResponse, status_code=201)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    settings = get_settings()
    if settings.auth_backend != "local":
        raise bad_request(
            "use_supabase_auth",
            "Registration is handled by Supabase Auth in this environment.",
        )

    username = normalize_username(payload.username)
    valid, reason = validate_username_format(username)
    if not valid:
        raise bad_request("invalid_username", reason or "Invalid username.")

    email = payload.email.strip().lower()
    display_name = payload.display_name.strip()
    if not display_name:
        raise bad_request("invalid_display_name", "Display name is required.")

    if db.execute(select(Profile.id).where(func.lower(Profile.username) == username)).scalar_one_or_none():
        raise conflict("username_taken", "This username is already taken. Please choose another.")
    if db.execute(select(Profile.id).where(func.lower(Profile.email) == email)).scalar_one_or_none():
        raise conflict("email_taken", "An account with this email already exists.")

    profile = Profile(
        username=username,
        display_name=display_name,
        email=email,
    )
    cred = LocalCredential(
        profile=profile,
        password_hash=hash_password(payload.password),
    )
    try:
        db.add(profile)
        db.add(cred)
        db.flush()
        _consume_invite_token(db, payload.invite_token, profile)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise conflict("account_conflict", "Username or email is already registered.")

    db.refresh(profile)
    token, expires_at = create_access_token(profile.id, profile.username)
    return AuthResponse(
        access_token=token,
        expires_at=ensure_utc_iso(expires_at) or "",
        user=_serialize_me(profile),
    )


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    settings = get_settings()
    if settings.auth_backend != "local":
        raise bad_request(
            "use_supabase_auth",
            "Login is handled by Supabase Auth in this environment.",
        )

    email = payload.email.strip().lower()
    profile = db.execute(
        select(Profile).where(func.lower(Profile.email) == email)
    ).scalar_one_or_none()
    if profile is None or profile.local_credential is None:
        raise unauthorized("Invalid email or password.")
    if not verify_password(payload.password, profile.local_credential.password_hash):
        raise unauthorized("Invalid email or password.")

    token, expires_at = create_access_token(profile.id, profile.username)
    return AuthResponse(
        access_token=token,
        expires_at=ensure_utc_iso(expires_at) or "",
        user=_serialize_me(profile),
    )


@router.post("/logout", response_model=MessageResponse)
def logout():
    return MessageResponse(message="Signed out successfully.")


@router.post("/forgot-password", response_model=ForgotPasswordResponse)
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    settings = get_settings()
    generic_msg = (
        "If an account matches that email address, a password reset link has been prepared."
    )
    if settings.auth_backend != "local":
        return ForgotPasswordResponse(message=generic_msg)

    email = payload.email.strip().lower()
    profile = db.execute(
        select(Profile).where(func.lower(Profile.email) == email)
    ).scalar_one_or_none()
    if profile is None:
        return ForgotPasswordResponse(message=generic_msg)

    raw_token = generate_opaque_token(32)
    reset_row = PasswordResetToken(
        profile_id=profile.id,
        token_hash=hash_opaque_token(raw_token),
        expires_at=datetime.now(timezone.utc) + timedelta(hours=1),
    )
    db.add(reset_row)
    db.commit()

    dev_link = None
    if not settings.is_production and settings.expose_dev_reset_link:
        dev_link = f"{settings.frontend_url.rstrip('/')}/reset-password?token={raw_token}"

    return ForgotPasswordResponse(message=generic_msg, dev_reset_link=dev_link)


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    token_hash = hash_opaque_token(payload.token.strip())
    reset_row = db.execute(
        select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash)
    ).scalar_one_or_none()
    if reset_row is None or reset_row.used_at is not None:
        raise bad_request("invalid_reset_token", "This password reset link is invalid or has already been used.")
    exp = reset_row.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < utcnow():
        raise bad_request("expired_reset_token", "This password reset link has expired. Please request a new one.")

    cred = db.execute(
        select(LocalCredential).where(LocalCredential.profile_id == reset_row.profile_id)
    ).scalar_one_or_none()
    if cred is None:
        raise bad_request("invalid_reset_token", "Password reset is not available for this account.")

    cred.password_hash = hash_password(payload.new_password)
    reset_row.used_at = utcnow()
    db.commit()
    return MessageResponse(message="Password updated successfully. You can now sign in.")


@router.get("/me", response_model=UserMeResponse)
def get_me(current_user: Profile = Depends(get_current_user)):
    return _serialize_me(current_user)


@router.patch("/me", response_model=UserMeResponse)
def update_me(
    payload: ProfileUpdateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.display_name is not None:
        dn = payload.display_name.strip()
        if not dn:
            raise bad_request("invalid_display_name", "Display name cannot be empty.")
        current_user.display_name = dn
    if payload.bio is not None:
        current_user.bio = payload.bio.strip()
    if payload.friends_only_sharing is not None:
        current_user.friends_only_sharing = payload.friends_only_sharing
    db.commit()
    db.refresh(current_user)
    return _serialize_me(current_user)
