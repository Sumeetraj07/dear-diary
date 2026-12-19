from __future__ import annotations

import hashlib
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import bcrypt
import jwt

from app.config import get_settings

USERNAME_RE = re.compile(r"^[a-z0-9_]{3,24}$")
RESERVED_USERNAMES = frozenset(
    {
        "admin",
        "administrator",
        "anonymous",
        "api",
        "auth",
        "dashboard",
        "deardiary",
        "explore",
        "feed",
        "friends",
        "help",
        "invite",
        "login",
        "logout",
        "me",
        "notifications",
        "opinions",
        "pages",
        "privacy",
        "profile",
        "register",
        "root",
        "settings",
        "shared",
        "stories",
        "story",
        "support",
        "system",
        "terms",
        "weekly",
    }
)


def normalize_username(raw: str) -> str:
    return raw.strip().lstrip("@").lower()


def validate_username_format(raw: str) -> tuple[bool, Optional[str]]:
    username = normalize_username(raw)
    if len(username) < 3 or len(username) > 24:
        return False, "Username must be between 3 and 24 characters."
    if not USERNAME_RE.match(username):
        return False, "Username can only contain lowercase letters, numbers, and underscores."
    if username in RESERVED_USERNAMES:
        return False, "This username is reserved."
    return True, None


def hash_password(password: str) -> str:
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except (ValueError, TypeError):
        return False


def create_access_token(user_id: str, username: str) -> tuple[str, datetime]:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=settings.jwt_expire_minutes)
    payload = {
        "sub": str(user_id),
        "username": username,
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
        "iss": "dear-diary",
        "type": "access",
    }
    token = jwt.encode(payload, settings.effective_jwt_secret(), algorithm=settings.jwt_algorithm)
    return token, expires_at


def decode_access_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    secret = settings.effective_jwt_secret()
    options: dict[str, Any] = {"verify_exp": True, "require": ["sub", "exp"]}
    decode_kwargs: dict[str, Any] = {
        "algorithms": [settings.jwt_algorithm if settings.auth_backend == "local" else "HS256"],
        "options": options,
    }
    if settings.auth_backend == "supabase":
        decode_kwargs["audience"] = "authenticated"
    else:
        decode_kwargs["issuer"] = "dear-diary"
    return jwt.decode(token, secret, **decode_kwargs)


def hash_opaque_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_opaque_token(nbytes: int = 32) -> str:
    return secrets.token_urlsafe(nbytes)


def create_media_token(
    *,
    storage_path: str,
    viewer_id: Optional[str],
    content_type: str,
    content_id: str,
) -> str:
    """Short-lived HMAC-signed JWT allowing <img> elements to load private media safely.
    The media endpoint STILL re-checks live DB authorization so revocation is immediate.
    """
    settings = get_settings()
    now = datetime.now(timezone.utc)
    exp = now + timedelta(seconds=settings.media_url_ttl_seconds)
    payload = {
        "path": storage_path,
        "viewer": str(viewer_id) if viewer_id else None,
        "ctype": content_type,
        "cid": str(content_id),
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
        "type": "media",
    }
    return jwt.encode(payload, settings.effective_media_secret(), algorithm="HS256")


def decode_media_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    payload = jwt.decode(
        token,
        settings.effective_media_secret(),
        algorithms=["HS256"],
        options={"verify_exp": True, "require": ["path", "ctype", "cid", "exp"]},
    )
    if payload.get("type") != "media":
        raise jwt.InvalidTokenError("Invalid media token type")
    return payload


def create_stream_token(user_id: str) -> str:
    """Short-lived token for EventSource SSE notifications (EventSource cannot send Bearer header)."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    exp = now + timedelta(minutes=15)
    payload = {
        "sub": str(user_id),
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
        "type": "sse",
    }
    return jwt.encode(payload, settings.effective_media_secret(), algorithm="HS256")


def decode_stream_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    payload = jwt.decode(
        token,
        settings.effective_media_secret(),
        algorithms=["HS256"],
        options={"verify_exp": True, "require": ["sub", "exp"]},
    )
    if payload.get("type") != "sse":
        raise jwt.InvalidTokenError("Invalid stream token type")
    return payload


def ensure_utc_iso(dt: Optional[datetime]) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")
