from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.core.errors import not_found
from app.core.privacy import (
    can_view_weekly_thought,
    count_active_shares,
    get_friend_ids,
    get_reaction_summary,
    has_active_share,
    serialize_opinion_or_thought,
)
from app.database import get_db
from app.models import ContentReaction, ContentShare, Profile, WeeklyThought, utcnow
from app.schemas.common import MessageResponse
from app.schemas.opinions import (
    ReactionToggleRequest,
    WeeklyThoughtCreate,
    WeeklyThoughtUpdate,
)

router = APIRouter(prefix="/weekly-thoughts", tags=["weekly_thoughts"])


@router.get("/mine")
def list_my_weekly_thoughts(
    status: str | None = Query(default=None, pattern="^(draft|published)$"),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(WeeklyThought).where(WeeklyThought.author_id == current_user.id)
    count_stmt = select(func.count(WeeklyThought.id)).where(WeeklyThought.author_id == current_user.id)
    if status:
        stmt = stmt.where(WeeklyThought.status == status)
        count_stmt = count_stmt.where(WeeklyThought.status == status)
    total = db.scalar(count_stmt) or 0
    rows = (
        db.execute(
            stmt.order_by(WeeklyThought.updated_at.desc(), WeeklyThought.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        .scalars()
        .all()
    )
    reactions_map = get_reaction_summary(db, "weekly_thought", [t.id for t in rows], current_user.id)
    items = [
        serialize_opinion_or_thought(
            item=t,
            content_type="weekly_thought",
            author_profile=current_user,
            viewer_id=current_user.id,
            friend_ids=set(),
            share_count=count_active_shares(db, "weekly_thought", t.id),
            reactions=reactions_map.get(t.id),
        )
        for t in rows
    ]
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get("/feed")
def weekly_thoughts_feed(
    scope: str = Query(default="all", pattern="^(all|friends|mine)$"),
    q: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    friend_ids = get_friend_ids(db, current_user.id)
    base_filter = [WeeklyThought.status == "published"]
    if scope == "mine":
        base_filter.append(WeeklyThought.author_id == current_user.id)
    elif scope == "friends":
        if not friend_ids:
            return {"items": [], "total": 0, "limit": limit, "offset": offset}
        base_filter.append(WeeklyThought.author_id.in_(friend_ids))

    if q and q.strip():
        pattern = f"%{q.strip().lower()}%"
        base_filter.append(
            or_(
                func.lower(WeeklyThought.title).like(pattern),
                func.lower(WeeklyThought.content).like(pattern),
            )
        )

    total = db.scalar(select(func.count(WeeklyThought.id)).where(*base_filter)) or 0
    rows = db.execute(
        select(WeeklyThought, Profile)
        .join(Profile, Profile.id == WeeklyThought.author_id)
        .where(*base_filter)
        .order_by(func.coalesce(WeeklyThought.published_at, WeeklyThought.created_at).desc())
        .limit(limit)
        .offset(offset)
    ).all()

    reactions_map = get_reaction_summary(db, "weekly_thought", [t.id for t, _ in rows], current_user.id)
    items = [
        serialize_opinion_or_thought(
            item=t,
            content_type="weekly_thought",
            author_profile=author,
            viewer_id=current_user.id,
            friend_ids=friend_ids,
            share_count=(
                count_active_shares(db, "weekly_thought", t.id)
                if t.author_id == current_user.id
                else 0
            ),
            reactions=reactions_map.get(t.id),
        )
        for t, author in rows
    ]
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get("/{thought_id}")
def get_weekly_thought(
    thought_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.execute(
        select(WeeklyThought, Profile)
        .join(Profile, Profile.id == WeeklyThought.author_id)
        .where(WeeklyThought.id == thought_id)
    ).first()
    if row is None:
        raise not_found("Weekly thought")
    thought, author = row
    if not can_view_weekly_thought(db, thought, current_user.id):
        raise not_found("Weekly thought")

    friend_ids = get_friend_ids(db, current_user.id)
    direct = has_active_share(db, "weekly_thought", thought.id, current_user.id)
    reactions_map = get_reaction_summary(db, "weekly_thought", [thought.id], current_user.id)
    return serialize_opinion_or_thought(
        item=thought,
        content_type="weekly_thought",
        author_profile=author,
        viewer_id=current_user.id,
        friend_ids=friend_ids,
        shared_directly=direct,
        share_count=(
            count_active_shares(db, "weekly_thought", thought.id)
            if thought.author_id == current_user.id
            else 0
        ),
        reactions=reactions_map.get(thought.id),
    )


@router.post("", status_code=201)
def create_weekly_thought(
    payload: WeeklyThoughtCreate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    week_label = payload.week_label
    if not week_label:
        now = utcnow()
        iso = now.isocalendar()
        week_label = f"Week {iso.week}, {iso.year}"

    thought = WeeklyThought(
        author_id=current_user.id,
        title=payload.title.strip(),
        content=payload.content.strip(),
        note_color=payload.note_color,
        week_label=week_label,
        status="draft",
        visibility="private",
    )
    db.add(thought)
    db.commit()
    db.refresh(thought)
    return serialize_opinion_or_thought(
        item=thought,
        content_type="weekly_thought",
        author_profile=current_user,
        viewer_id=current_user.id,
        friend_ids=set(),
        share_count=0,
    )


@router.patch("/{thought_id}")
def update_weekly_thought(
    thought_id: str,
    payload: WeeklyThoughtUpdate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    thought = db.execute(select(WeeklyThought).where(WeeklyThought.id == thought_id)).scalar_one_or_none()
    if thought is None or thought.author_id != current_user.id:
        raise not_found("Weekly thought")

    if payload.title is not None:
        thought.title = payload.title.strip()
    if payload.content is not None:
        thought.content = payload.content.strip()
    if payload.note_color is not None:
        thought.note_color = payload.note_color
    if payload.week_label is not None:
        thought.week_label = payload.week_label.strip() or None
    db.commit()
    db.refresh(thought)
    reactions_map = get_reaction_summary(db, "weekly_thought", [thought.id], current_user.id)
    return serialize_opinion_or_thought(
        item=thought,
        content_type="weekly_thought",
        author_profile=current_user,
        viewer_id=current_user.id,
        friend_ids=set(),
        share_count=count_active_shares(db, "weekly_thought", thought.id),
        reactions=reactions_map.get(thought.id),
    )


@router.post("/{thought_id}/publish")
def publish_weekly_thought(
    thought_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    thought = db.execute(select(WeeklyThought).where(WeeklyThought.id == thought_id)).scalar_one_or_none()
    if thought is None or thought.author_id != current_user.id:
        raise not_found("Weekly thought")

    thought.status = "published"
    thought.visibility = "public"
    if thought.published_at is None:
        thought.published_at = utcnow()
    db.commit()
    db.refresh(thought)
    reactions_map = get_reaction_summary(db, "weekly_thought", [thought.id], current_user.id)
    return serialize_opinion_or_thought(
        item=thought,
        content_type="weekly_thought",
        author_profile=current_user,
        viewer_id=current_user.id,
        friend_ids=set(),
        share_count=count_active_shares(db, "weekly_thought", thought.id),
        reactions=reactions_map.get(thought.id),
    )


@router.post("/{thought_id}/unpublish")
def unpublish_weekly_thought(
    thought_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    thought = db.execute(select(WeeklyThought).where(WeeklyThought.id == thought_id)).scalar_one_or_none()
    if thought is None or thought.author_id != current_user.id:
        raise not_found("Weekly thought")

    share_count = count_active_shares(db, "weekly_thought", thought.id)
    thought.status = "draft"
    thought.visibility = "shared" if share_count > 0 else "private"
    db.commit()
    db.refresh(thought)
    reactions_map = get_reaction_summary(db, "weekly_thought", [thought.id], current_user.id)
    return serialize_opinion_or_thought(
        item=thought,
        content_type="weekly_thought",
        author_profile=current_user,
        viewer_id=current_user.id,
        friend_ids=set(),
        share_count=share_count,
        reactions=reactions_map.get(thought.id),
    )


@router.delete("/{thought_id}", response_model=MessageResponse)
def delete_weekly_thought(
    thought_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    thought = db.execute(select(WeeklyThought).where(WeeklyThought.id == thought_id)).scalar_one_or_none()
    if thought is None or thought.author_id != current_user.id:
        raise not_found("Weekly thought")

    db.execute(
        delete(ContentShare).where(
            ContentShare.content_type == "weekly_thought", ContentShare.content_id == thought.id
        )
    )
    db.execute(
        delete(ContentReaction).where(
            ContentReaction.content_type == "weekly_thought", ContentReaction.content_id == thought.id
        )
    )
    db.delete(thought)
    db.commit()
    return MessageResponse(message="Weekly thought deleted.")


@router.post("/{thought_id}/reactions")
def toggle_thought_reaction(
    thought_id: str,
    payload: ReactionToggleRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    thought = db.execute(select(WeeklyThought).where(WeeklyThought.id == thought_id)).scalar_one_or_none()
    if thought is None or not can_view_weekly_thought(db, thought, current_user.id):
        raise not_found("Weekly thought")

    existing = db.execute(
        select(ContentReaction).where(
            ContentReaction.user_id == current_user.id,
            ContentReaction.content_type == "weekly_thought",
            ContentReaction.content_id == thought.id,
            ContentReaction.reaction == payload.reaction,
        )
    ).scalar_one_or_none()
    if existing:
        db.delete(existing)
    else:
        db.add(
            ContentReaction(
                user_id=current_user.id,
                content_type="weekly_thought",
                content_id=thought.id,
                reaction=payload.reaction,
            )
        )
    db.commit()
    return get_reaction_summary(db, "weekly_thought", [thought.id], current_user.id)[thought.id]
