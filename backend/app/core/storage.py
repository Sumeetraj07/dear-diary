from __future__ import annotations

import uuid
from pathlib import Path
from typing import Optional

import httpx

from app.config import get_settings
from app.core.errors import bad_request
from app.core.security import create_media_token

ALLOWED_IMAGE_TYPES: dict[str, tuple[str, str]] = {
    "image/jpeg": (".jpg", "image/jpeg"),
    "image/png": (".png", "image/png"),
    "image/webp": (".webp", "image/webp"),
    "image/gif": (".gif", "image/gif"),
}


def detect_image_type_from_magic(data: bytes) -> Optional[str]:
    """Validate actual image file contents using magic bytes (never trust client MIME headers alone)."""
    if len(data) < 12:
        return None
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def validate_image_upload(data: bytes, declared_mime: Optional[str]) -> tuple[str, str]:
    settings = get_settings()
    if not data:
        raise bad_request("empty_file", "Uploaded file is empty.")
    if len(data) > settings.max_upload_bytes:
        raise bad_request(
            "file_too_large",
            f"Image exceeds maximum allowed size of {settings.max_upload_size_mb} MB.",
        )
    detected = detect_image_type_from_magic(data)
    if not detected or detected not in ALLOWED_IMAGE_TYPES:
        raise bad_request(
            "invalid_image_type",
            "Only valid JPEG, PNG, WebP, or GIF images are allowed.",
        )
    # Reject mismatched non-image declarations while tolerating generic octet-stream if magic matches
    if declared_mime and declared_mime not in ("application/octet-stream", detected):
        norm = "image/jpeg" if declared_mime == "image/jpg" else declared_mime
        if norm != detected:
            raise bad_request(
                "mime_mismatch",
                "Image content does not match the declared file type.",
            )
    ext, canonical_mime = ALLOWED_IMAGE_TYPES[detected]
    return ext, canonical_mime


def _safe_local_path(storage_path: str) -> Path:
    settings = get_settings()
    base = settings.resolved_local_storage_dir
    target = (base / storage_path).resolve()
    if not str(target).startswith(str(base)):
        raise bad_request("invalid_storage_path", "Invalid storage path.")
    return target


def save_image_bytes(
    *,
    owner_id: str,
    folder: str,
    data: bytes,
    ext: str,
    mime_type: str,
) -> str:
    """Persist validated image bytes to configured storage backend (Supabase Storage or local private disk)."""
    settings = get_settings()
    filename = f"{uuid.uuid4().hex}{ext}"
    storage_path = f"{owner_id}/{folder}/{filename}"

    if settings.storage_backend == "supabase":
        if not settings.supabase_url or not settings.supabase_service_role_key:
            raise RuntimeError(
                "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required when STORAGE_BACKEND=supabase"
            )
        url = (
            f"{settings.supabase_url.rstrip('/')}/storage/v1/object/"
            f"{settings.supabase_storage_bucket}/{storage_path}"
        )
        headers = {
            "Authorization": f"Bearer {settings.supabase_service_role_key}",
            "apikey": settings.supabase_service_role_key,
            "Content-Type": mime_type,
            "x-upsert": "false",
        }
        with httpx.Client(timeout=20.0) as client:
            resp = client.post(url, content=data, headers=headers)
            if resp.status_code not in (200, 201):
                raise RuntimeError(f"Supabase storage upload failed ({resp.status_code}): {resp.text}")
        return storage_path

    target = _safe_local_path(storage_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return storage_path


def read_local_image(storage_path: str) -> tuple[bytes, Path]:
    target = _safe_local_path(storage_path)
    if not target.is_file():
        raise FileNotFoundError(storage_path)
    return target.read_bytes(), target


def delete_stored_image(storage_path: Optional[str]) -> None:
    if not storage_path:
        return
    settings = get_settings()
    if settings.storage_backend == "supabase":
        if not settings.supabase_url or not settings.supabase_service_role_key:
            return
        url = (
            f"{settings.supabase_url.rstrip('/')}/storage/v1/object/"
            f"{settings.supabase_storage_bucket}"
        )
        headers = {
            "Authorization": f"Bearer {settings.supabase_service_role_key}",
            "apikey": settings.supabase_service_role_key,
            "Content-Type": "application/json",
        }
        try:
            with httpx.Client(timeout=10.0) as client:
                client.request("DELETE", url, json={"prefixes": [storage_path]}, headers=headers)
        except Exception:
            pass
        return

    try:
        target = _safe_local_path(storage_path)
        if target.is_file():
            target.unlink()
    except Exception:
        pass


def get_authorized_media_url(
    *,
    storage_path: Optional[str],
    viewer_id: Optional[str],
    content_type: str,
    content_id: str,
) -> Optional[str]:
    """Return a short-lived signed URL ONLY after caller has authorized access to the parent record."""
    if not storage_path:
        return None
    settings = get_settings()
    if settings.storage_backend == "supabase":
        if settings.supabase_url and settings.supabase_service_role_key:
            url = (
                f"{settings.supabase_url.rstrip('/')}/storage/v1/object/sign/"
                f"{settings.supabase_storage_bucket}/{storage_path}"
            )
            headers = {
                "Authorization": f"Bearer {settings.supabase_service_role_key}",
                "apikey": settings.supabase_service_role_key,
                "Content-Type": "application/json",
            }
            try:
                with httpx.Client(timeout=8.0) as client:
                    resp = client.post(
                        url,
                        json={"expiresIn": settings.media_url_ttl_seconds},
                        headers=headers,
                    )
                    if resp.status_code == 200:
                        signed_rel = resp.json().get("signedURL", "")
                        if signed_rel:
                            return f"{settings.supabase_url.rstrip('/')}/storage/v1{signed_rel}"
            except Exception:
                pass
    token = create_media_token(
        storage_path=storage_path,
        viewer_id=viewer_id,
        content_type=content_type,
        content_id=content_id,
    )
    return f"{settings.api_prefix}/uploads/media?token={token}"
