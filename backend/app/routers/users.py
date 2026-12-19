from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.core.errors import not_found
from app.core.privacy import get_friend_ids
from app.core.security import ensure_utc_iso, normalize_username
from app.core.storage import get_authorized_media_url
from app.database import get_db
from app.models import (
    Chapter,
    ContentShare,
    FriendRequest,
    Friendship,
    MemoryPage,
    Notification,
    Opinion,
    Profile,
    Story,
    WeeklyThought,
)
from app.schemas.auth import PublicProfileResponse

router = APIRouter(prefix="/users", tags=["users"])


def _relationship_between(db: Session, me_id: str, other_id: str) -> tuple[str, str | None]:
    if me_id == other_id:
        return "self", None
    if db.execute(
        select(Friendship.id).where(Friendship.user_id == me_id, Friendship.friend_id == other_id)
    ).scalar_one_or_none():
        return "friend", None
    sent = db.execute(
        select(FriendRequest.id).where(
            FriendRequest.sender_id == me_id,
            FriendRequest.receiver_id == other_id,
            FriendRequest.status == "pending",
        )
    ).scalar_one_or_none()
    if sent:
        return "pending_sent", sent
    received = db.execute(
        select(FriendRequest.id).where(
            FriendRequest.sender_id == other_id,
            FriendRequest.receiver_id == me_id,
            FriendRequest.status == "pending",
        )
    ).scalar_one_or_none()
    if received:
        return "pending_received", received
    return "none", None


def _to_public_profile(db: Session, viewer: Profile, target: Profile) -> PublicProfileResponse:
    rel, req_id = _relationship_between(db, viewer.id, target.id)
    return PublicProfileResponse(
        id=target.id,
        username=target.username,
        display_name=target.display_name,
        avatar_url=(
            get_authorized_media_url(
                storage_path=target.avatar_path,
                viewer_id=viewer.id,
                content_type="avatar",
                content_id=target.id,
            )
            if target.avatar_path
            else None
        ),
        bio=target.bio,
        relationship=rel,
        pending_request_id=req_id,
    )


@router.get("/search", response_model=list[PublicProfileResponse])
def search_users(
    q: str = Query(..., min_length=1, max_length=40),
    exclude_self: bool = Query(default=True),
    limit: int = Query(default=15, ge=1, le=30),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    term = q.strip().lstrip("@").lower()
    if not term:
        return []
    pattern = f"%{term}%"
    stmt = select(Profile).where(
        or_(
            func.lower(Profile.username).like(pattern),
            func.lower(Profile.display_name).like(pattern),
        )
    )
    if exclude_self:
        stmt = stmt.where(Profile.id != current_user.id)
    stmt = stmt.order_by(
        # Exact username matches first
        func.lower(Profile.username) != term,
        Profile.username.asc(),
    ).limit(limit)
    rows = db.execute(stmt).scalars().all()
    return [_to_public_profile(db, current_user, p) for p in rows]


@router.get("/summary")
def dashboard_summary(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    uid = current_user.id
    opinions_count = db.scalar(select(func.count(Opinion.id)).where(Opinion.author_id == uid)) or 0
    opinions_published = (
        db.scalar(
            select(func.count(Opinion.id)).where(Opinion.author_id == uid, Opinion.status == "published")
        )
        or 0
    )
    thoughts_count = (
        db.scalar(select(func.count(WeeklyThought.id)).where(WeeklyThought.author_id == uid)) or 0
    )
    stories_count = db.scalar(select(func.count(Story.id)).where(Story.author_id == uid)) or 0
    chapters_count = (
        db.scalar(
            select(func.count(Chapter.id))
            .join(Story, Story.id == Chapter.story_id)
            .where(Story.author_id == uid)
        )
        or 0
    )
    pages_count = db.scalar(select(func.count(MemoryPage.id)).where(MemoryPage.author_id == uid)) or 0
    friends_count = len(get_friend_ids(db, uid))
    incoming_requests = (
        db.scalar(
            select(func.count(FriendRequest.id)).where(
                FriendRequest.receiver_id == uid, FriendRequest.status == "pending"
            )
        )
        or 0
    )
    shared_with_me = (
        db.scalar(
            select(func.count(ContentShare.id)).where(
                ContentShare.recipient_id == uid, ContentShare.revoked_at.is_(None)
            )
        )
        or 0
    )
    unread_notifications = (
        db.scalar(
            select(func.count(Notification.id)).where(
                Notification.recipient_id == uid, Notification.is_read.is_(False)
            )
        )
        or 0
    )

    recent_stories = (
        db.execute(
            select(Story)
            .where(Story.author_id == uid)
            .order_by(Story.updated_at.desc())
            .limit(3)
        )
        .scalars()
        .all()
    )
    recent_pages = (
        db.execute(
            select(MemoryPage)
            .where(MemoryPage.author_id == uid)
            .order_by(MemoryPage.updated_at.desc())
            .limit(3)
        )
        .scalars()
        .all()
    )
    recent_opinions = (
        db.execute(
            select(Opinion)
            .where(Opinion.author_id == uid)
            .order_by(Opinion.updated_at.desc())
            .limit(4)
        )
        .scalars()
        .all()
    )

    return {
        "counts": {
            "opinions": opinions_count,
            "opinions_published": opinions_published,
            "weekly_thoughts": thoughts_count,
            "stories": stories_count,
            "chapters": chapters_count,
            "pages": pages_count,
            "friends": friends_count,
            "incoming_requests": incoming_requests,
            "shared_with_me": shared_with_me,
            "unread_notifications": unread_notifications,
        },
        "recent_stories": [
            {
                "id": s.id,
                "title": s.title,
                "status": s.status,
                "visibility": s.visibility,
                "chapter_count": len(s.chapters),
                "updated_at": ensure_utc_iso(s.updated_at),
            }
            for s in recent_stories
        ],
        "recent_pages": [
            {
                "id": p.id,
                "title": p.title,
                "status": p.status,
                "visibility": p.visibility,
                "image_count": len(p.images),
                "memory_date": p.memory_date.isoformat() if p.memory_date else None,
                "updated_at": ensure_utc_iso(p.updated_at),
            }
            for p in recent_pages
        ],
        "recent_opinions": [
            {
                "id": o.id,
                "title": o.title,
                "note_color": o.note_color,
                "status": o.status,
                "updated_at": ensure_utc_iso(o.updated_at),
            }
            for o in recent_opinions
        ],
    }


@router.get("/{username}", response_model=PublicProfileResponse)
def get_user_profile(
    username: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    norm = normalize_username(username)
    target = db.execute(
        select(Profile).where(func.lower(Profile.username) == norm)
    ).scalar_one_or_none()
    if target is None:
        raise not_found("User")
    return _to_public_profile(db, current_user, target)
