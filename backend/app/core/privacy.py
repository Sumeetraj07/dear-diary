from __future__ import annotations

from typing import Optional

from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.core.security import ensure_utc_iso
from app.core.storage import get_authorized_media_url
from app.models import (
    ContentReaction,
    ContentShare,
    Friendship,
    MemoryPage,
    Opinion,
    Profile,
    Story,
    WeeklyThought,
)


def get_friend_ids(db: Session, user_id: str) -> set[str]:
    rows = db.execute(select(Friendship.friend_id).where(Friendship.user_id == user_id)).scalars().all()
    return set(rows)


def are_friends(db: Session, user_a: str, user_b: str) -> bool:
    if user_a == user_b:
        return False
    row = db.execute(
        select(Friendship.id).where(
            Friendship.user_id == user_a,
            Friendship.friend_id == user_b,
        )
    ).scalar_one_or_none()
    return row is not None


def has_active_share(db: Session, content_type: str, content_id: str, user_id: Optional[str]) -> bool:
    if not user_id:
        return False
    row = db.execute(
        select(ContentShare.id).where(
            and_(
                ContentShare.content_type == content_type,
                ContentShare.content_id == content_id,
                ContentShare.recipient_id == user_id,
                ContentShare.revoked_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    return row is not None


def count_active_shares(db: Session, content_type: str, content_id: str) -> int:
    return len(
        db.execute(
            select(ContentShare.id).where(
                ContentShare.content_type == content_type,
                ContentShare.content_id == content_id,
                ContentShare.revoked_at.is_(None),
            )
        ).scalars().all()
    )


def can_view_story(db: Session, story: Story, viewer_id: Optional[str]) -> bool:
    if viewer_id and story.author_id == viewer_id:
        return True
    if story.status == "published" and story.visibility == "public":
        return True
    if viewer_id and has_active_share(db, "story", story.id, viewer_id):
        return True
    return False


def can_view_page(db: Session, page: MemoryPage, viewer_id: Optional[str]) -> bool:
    if viewer_id and page.author_id == viewer_id:
        return True
    if page.status == "published" and page.visibility == "public":
        return True
    if viewer_id and has_active_share(db, "page", page.id, viewer_id):
        return True
    return False


def can_view_opinion(db: Session, opinion: Opinion, viewer_id: Optional[str]) -> bool:
    if not viewer_id:
        return False
    if opinion.author_id == viewer_id:
        return True
    if opinion.status == "published":
        return True
    return has_active_share(db, "opinion", opinion.id, viewer_id)


def can_view_weekly_thought(db: Session, thought: WeeklyThought, viewer_id: Optional[str]) -> bool:
    if not viewer_id:
        return False
    if thought.author_id == viewer_id:
        return True
    if thought.status == "published":
        return True
    return has_active_share(db, "weekly_thought", thought.id, viewer_id)


def get_reaction_summary(
    db: Session, content_type: str, content_ids: list[str], viewer_id: str
) -> dict[str, dict]:
    """Return aggregate reaction counts and viewer's own reactions — NEVER lists reacting users."""
    result: dict[str, dict] = {
        cid: {"counts": {"resonate": 0, "insightful": 0, "heart": 0}, "my_reactions": []}
        for cid in content_ids
    }
    if not content_ids:
        return result
    rows = db.execute(
        select(
            ContentReaction.content_id,
            ContentReaction.reaction,
            ContentReaction.user_id,
        ).where(
            ContentReaction.content_type == content_type,
            ContentReaction.content_id.in_(content_ids),
        )
    ).all()
    for cid, reaction, uid in rows:
        entry = result.get(cid)
        if not entry:
            continue
        if reaction in entry["counts"]:
            entry["counts"][reaction] += 1
        if uid == viewer_id and reaction not in entry["my_reactions"]:
            entry["my_reactions"].append(reaction)
    return result


def serialize_opinion_or_thought(
    *,
    item: Opinion | WeeklyThought,
    content_type: str,
    author_profile: Profile,
    viewer_id: str,
    friend_ids: set[str],
    shared_directly: bool = False,
    share_count: int = 0,
    reactions: Optional[dict] = None,
) -> dict:
    """CRITICAL PRIVACY BOUNDARY:
    Enforces anonymity strictly on the backend. Non-friends NEVER receive
    author_id, author_username, author_display_name, or avatar metadata in any field.
    """
    is_owner = item.author_id == viewer_id
    is_friend = (not is_owner) and (item.author_id in friend_ids)
    # Direct private share to a non-friend recipient reveals the sender who explicitly shared it
    reveal_identity = is_owner or is_friend or (shared_directly and item.status != "published")

    if is_owner:
        author_status = "you"
    elif is_friend:
        author_status = "friend"
    elif shared_directly and item.status != "published":
        author_status = "shared_by"
    else:
        author_status = "anonymous"

    payload: dict = {
        "id": item.id,
        "content_type": content_type,
        "title": item.title,
        "content": item.content,
        "note_color": item.note_color,
        "status": item.status,
        "visibility": item.visibility,
        "published_at": ensure_utc_iso(item.published_at),
        "created_at": ensure_utc_iso(item.created_at),
        "updated_at": ensure_utc_iso(item.updated_at),
        "is_owner": is_owner,
        "author_status": author_status,
        "author_display": f"@{author_profile.username}" if reveal_identity else "Anonymous",
        "author_username": author_profile.username if reveal_identity else None,
        "author_display_name": author_profile.display_name if reveal_identity else None,
        "author_avatar_url": (
            get_authorized_media_url(
                storage_path=author_profile.avatar_path,
                viewer_id=viewer_id,
                content_type="avatar",
                content_id=author_profile.id,
            )
            if reveal_identity and author_profile.avatar_path
            else None
        ),
        "reactions": reactions or {"counts": {"resonate": 0, "insightful": 0, "heart": 0}, "my_reactions": []},
    }
    if is_owner:
        payload["share_count"] = share_count
    if isinstance(item, WeeklyThought):
        payload["week_label"] = item.week_label
    return payload
