from __future__ import annotations

from typing import Optional

import jwt
from fastapi import Depends, Header
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.errors import unauthorized
from app.core.security import decode_access_token
from app.database import get_db
from app.models import Profile


def _extract_bearer(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    token = parts[1].strip()
    return token or None


def _resolve_profile(db: Session, token: str) -> Profile:
    try:
        payload = decode_access_token(token)
    except jwt.ExpiredSignatureError:
        raise unauthorized("Your session has expired. Please sign in again.")
    except jwt.InvalidTokenError:
        raise unauthorized("Invalid authentication token.")

    user_id = payload.get("sub")
    if not user_id:
        raise unauthorized("Invalid authentication payload.")

    profile = db.execute(select(Profile).where(Profile.id == str(user_id))).scalar_one_or_none()
    if profile is None:
        settings = get_settings()
        if settings.auth_backend == "supabase":
            raise unauthorized(
                "Profile not found. Complete registration by selecting a unique username."
            )
        raise unauthorized("Account not found.")
    return profile


def get_current_user(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> Profile:
    token = _extract_bearer(authorization)
    if not token:
        raise unauthorized("Authentication token missing.")
    return _resolve_profile(db, token)


def optional_current_user(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> Optional[Profile]:
    token = _extract_bearer(authorization)
    if not token:
        return None
    try:
        return _resolve_profile(db, token)
    except Exception:
        return None
