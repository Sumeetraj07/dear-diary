from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.core.errors import bad_request, conflict, forbidden, not_found
from app.core.privacy import are_friends, count_active_shares
from app.core.realtime import notification_hub
from app.core.security import ensure_utc_iso, normalize_username
from app.database import get_db
from app.models import (
    ContentShare,
    MemoryPage,
    Notification,
    Opinion,
    Profile,
    Story,
    WeeklyThought,
    utcnow,
)
from app.schemas.common import MessageResponse
from app.schemas.sharing import ShareCreateRequest

router = APIRouter(prefix="/sharing", tags=["sharing"])

_TYPE_META = {
    "story": (Story, "story_shared", "story"),
    "page": (MemoryPage, "page_shared", "memory page"),
    "opinion": (Opinion, "opinion_shared", "opinion"),
    "weekly_thought": (WeeklyThought, "weekly_thought_shared", "weekly thought"),
}


def _load_content_summary(db: Session, content_type: str, content_id: str) -> dict | None:
    model_info = _TYPE_META.get(content_type)
    if not model_info:
        return None
    model = model_info[0]
    row = db.execute(select(model).where(model.id == content_id)).scalar_one_or_none()
    if row is None:
        return None
    if content_type == "story":
        return {
            "title": row.title,
            "preview": (row.description or "")[:160],
            "status": row.status,
            "visibility": row.visibility,
            "meta": f"{len(row.chapters)} chapter{'s' if len(row.chapters) != 1 else ''}",
        }
    if content_type == "page":
        return {
            "title": row.title,
            "preview": (row.description or "")[:160],
            "status": row.status,
            "visibility": row.visibility,
            "meta": f"{len(row.images)} photo{'s' if len(row.images) != 1 else ''}",
        }
    return {
        "title": row.title,
        "preview": (row.content or "")[:160],
        "status": row.status,
        "visibility": row.visibility,
        "meta": "sticky note",
    }


@router.get("/shared-with-me")
def list_shared_with_me(
    content_type: str | None = Query(default=None, pattern="^(story|page|opinion|weekly_thought)$"),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = (
        select(ContentShare, Profile)
        .join(Profile, Profile.id == ContentShare.owner_id)
        .where(
            ContentShare.recipient_id == current_user.id,
            ContentShare.revoked_at.is_(None),
        )
    )
    if content_type:
        stmt = stmt.where(ContentShare.content_type == content_type)
    rows = db.execute(stmt.order_by(ContentShare.created_at.desc())).all()

    items = []
    for share, owner in rows:
        summary = _load_content_summary(db, share.content_type, share.content_id)
        if not summary:
            continue
        items.append(
            {
                "share_id": share.id,
                "content_type": share.content_type,
                "content_id": share.content_id,
                "owner_username": owner.username,
                "owner_display_name": owner.display_name,
                "shared_at": ensure_utc_iso(share.created_at),
                **summary,
            }
        )
    return {"items": items, "total": len(items)}


@router.get("/my-shares")
def list_my_shares(
    content_type: str | None = Query(default=None, pattern="^(story|page|opinion|weekly_thought)$"),
    content_id: str | None = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = (
        select(ContentShare, Profile)
        .join(Profile, Profile.id == ContentShare.recipient_id)
        .where(
            ContentShare.owner_id == current_user.id,
            ContentShare.revoked_at.is_(None),
        )
    )
    if content_type:
        stmt = stmt.where(ContentShare.content_type == content_type)
    if content_id:
        stmt = stmt.where(ContentShare.content_id == content_id)
    rows = db.execute(stmt.order_by(ContentShare.created_at.desc())).all()

    items = []
    for share, recipient in rows:
        summary = _load_content_summary(db, share.content_type, share.content_id)
        if not summary:
            continue
        items.append(
            {
                "share_id": share.id,
                "content_type": share.content_type,
                "content_id": share.content_id,
                "recipient_id": recipient.id,
                "recipient_username": recipient.username,
                "recipient_display_name": recipient.display_name,
                "shared_at": ensure_utc_iso(share.created_at),
                "title": summary["title"],
                "meta": summary["meta"],
                "status": summary["status"],
            }
        )
    return {"items": items, "total": len(items)}


@router.post("", status_code=201)
def create_share(
    payload: ShareCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    meta = _TYPE_META.get(payload.content_type)
    if not meta:
        raise bad_request("invalid_content_type", "Unsupported content type.")
    model, notif_type, label = meta

    # Strict ownership check — only owner can share their content
    item = db.execute(select(model).where(model.id == payload.content_id)).scalar_one_or_none()
    if item is None or item.author_id != current_user.id:
        raise not_found(label.capitalize())

    recipient_username = normalize_username(payload.recipient_username)
    recipient = db.execute(
        select(Profile).where(func.lower(Profile.username) == recipient_username)
    ).scalar_one_or_none()
    if recipient is None:
        raise not_found("Recipient username")
    if recipient.id == current_user.id:
        raise bad_request("self_share", "You cannot share content with yourself.")

    # Direct sharing works independently of friendship, UNLESS the owner explicitly restricts
    if current_user.friends_only_sharing and not are_friends(db, current_user.id, recipient.id):
        raise forbidden(
            "You have enabled friends-only sharing in your privacy settings. Add this user as a friend first."
        )

    existing = db.execute(
        select(ContentShare).where(
            and_(
                ContentShare.content_type == payload.content_type,
                ContentShare.content_id == payload.content_id,
                ContentShare.recipient_id == recipient.id,
                ContentShare.revoked_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if existing:
        raise conflict("already_shared", f"Already shared with @{recipient.username}.")

    share = ContentShare(
        owner_id=current_user.id,
        recipient_id=recipient.id,
        content_type=payload.content_type,
        content_id=payload.content_id,
    )
    if item.visibility == "private":
        item.visibility = "shared"

    notif = Notification(
        recipient_id=recipient.id,
        sender_id=current_user.id,
        notification_type=notif_type,
        title=f"@{current_user.username} shared a {label} with you",
        message=f'"{item.title}"',
        related_content_type=payload.content_type,
        related_content_id=item.id,
    )
    db.add(share)
    db.add(notif)
    db.commit()
    db.refresh(share)

    notification_hub.publish(
        recipient.id,
        "notification",
        {
            "id": notif.id,
            "notification_type": notif.notification_type,
            "title": notif.title,
            "message": notif.message,
            "sender_username": current_user.username,
        },
    )

    return {
        "share_id": share.id,
        "content_type": share.content_type,
        "content_id": share.content_id,
        "recipient_id": recipient.id,
        "recipient_username": recipient.username,
        "recipient_display_name": recipient.display_name,
        "shared_at": ensure_utc_iso(share.created_at),
    }


@router.delete("/{share_id}", response_model=MessageResponse)
def revoke_share(
    share_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    share = db.execute(select(ContentShare).where(ContentShare.id == share_id)).scalar_one_or_none()
    if share is None or share.owner_id != current_user.id:
        raise not_found("Share permission")
    if share.revoked_at is not None:
        return MessageResponse(message="Access was already revoked.")

    share.revoked_at = utcnow()
    db.flush()

    # If no active shares remain and item is draft/shared, mark it strictly private again
    remaining = count_active_shares(db, share.content_type, share.content_id)
    if remaining == 0:
        model_info = _TYPE_META.get(share.content_type)
        if model_info:
            model = model_info[0]
            item = db.execute(select(model).where(model.id == share.content_id)).scalar_one_or_none()
            if item and item.status != "published" and item.visibility == "shared":
                item.visibility = "private"

    db.commit()
    return MessageResponse(message="Access revoked immediately.")
