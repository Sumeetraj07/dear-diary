from __future__ import annotations

import mimetypes

import jwt
from fastapi import APIRouter, Depends, File, Query, Response, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.core.errors import not_found, unauthorized
from app.core.privacy import can_view_page, can_view_story
from app.core.security import decode_media_token
from app.core.storage import (
    delete_stored_image,
    get_authorized_media_url,
    read_local_image,
    save_image_bytes,
    validate_image_upload,
)
from app.database import get_db
from app.models import MemoryPage, PageImage, Profile, Story

router = APIRouter(prefix="/uploads", tags=["uploads"])


@router.post("/avatar")
async def upload_avatar(
    file: UploadFile = File(...),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    data = await file.read()
    ext, canonical_mime = validate_image_upload(data, file.content_type)
    old_path = current_user.avatar_path
    new_path = save_image_bytes(
        owner_id=current_user.id,
        folder="avatars",
        data=data,
        ext=ext,
        mime_type=canonical_mime,
    )
    current_user.avatar_path = new_path
    db.commit()
    if old_path and old_path != new_path:
        delete_stored_image(old_path)
    return {
        "avatar_url": get_authorized_media_url(
            storage_path=new_path,
            viewer_id=current_user.id,
            content_type="avatar",
            content_id=current_user.id,
        )
    }


@router.get("/media")
def serve_signed_media(
    token: str = Query(..., min_length=10),
    db: Session = Depends(get_db),
):
    """Serve private media strictly after:
    1) Verifying the short-lived HMAC media token, AND
    2) Re-checking LIVE database authorization (so revoking a share immediately blocks image access).
    """
    try:
        payload = decode_media_token(token)
    except jwt.ExpiredSignatureError:
        raise unauthorized("Media link has expired.")
    except jwt.InvalidTokenError:
        raise unauthorized("Invalid media link.")

    storage_path = payload["path"]
    viewer_id = payload.get("viewer")
    ctype = payload["ctype"]
    cid = payload["cid"]

    mime_type: str | None = None
    if ctype == "page_image":
        page = db.execute(select(MemoryPage).where(MemoryPage.id == cid)).scalar_one_or_none()
        if page is None or not can_view_page(db, page, viewer_id):
            raise not_found("Media")
        img = db.execute(
            select(PageImage).where(PageImage.page_id == page.id, PageImage.storage_path == storage_path)
        ).scalar_one_or_none()
        if img is None:
            raise not_found("Media")
        mime_type = img.mime_type
    elif ctype == "story_cover":
        story = db.execute(select(Story).where(Story.id == cid)).scalar_one_or_none()
        if story is None or story.cover_image != storage_path or not can_view_story(db, story, viewer_id):
            raise not_found("Media")
    elif ctype == "avatar":
        if not viewer_id:
            raise not_found("Media")
        prof = db.execute(select(Profile).where(Profile.id == cid)).scalar_one_or_none()
        if prof is None or prof.avatar_path != storage_path:
            raise not_found("Media")
    else:
        raise not_found("Media")

    try:
        data, path_obj = read_local_image(storage_path)
    except FileNotFoundError:
        raise not_found("Media")

    if not mime_type:
        guessed, _ = mimetypes.guess_type(path_obj.name)
        mime_type = guessed or "application/octet-stream"

    return Response(
        content=data,
        media_type=mime_type,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=60",
        },
    )
