from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.core.errors import not_found
from app.core.privacy import (
    can_view_opinion,
    count_active_shares,
    get_friend_ids,
    get_reaction_summary,
    has_active_share,
    serialize_opinion_or_thought,
)
from app.database import get_db
from app.models import ContentReaction, ContentShare, Opinion, Profile, utcnow
from app.schemas.common import MessageResponse
from app.schemas.opinions import OpinionCreate, OpinionUpdate, ReactionToggleRequest

router = APIRouter(prefix="/opinions", tags=["opinions"])


@router.get("/mine")
def list_my_opinions(
    status: str | None = Query(default=None, pattern="^(draft|published)$"),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(Opinion).where(Opinion.author_id == current_user.id)
    count_stmt = select(func.count(Opinion.id)).where(Opinion.author_id == current_user.id)
    if status:
        stmt = stmt.where(Opinion.status == status)
        count_stmt = count_stmt.where(Opinion.status == status)
    total = db.scalar(count_stmt) or 0
    rows = (
        db.execute(stmt.order_by(Opinion.updated_at.desc(), Opinion.created_at.desc()).limit(limit).offset(offset))
        .scalars()
        .all()
    )
    reactions_map = get_reaction_summary(db, "opinion", [o.id for o in rows], current_user.id)
    items = [
        serialize_opinion_or_thought(
            item=o,
            content_type="opinion",
            author_profile=current_user,
            viewer_id=current_user.id,
            friend_ids=set(),
            share_count=count_active_shares(db, "opinion", o.id),
            reactions=reactions_map.get(o.id),
        )
        for o in rows
    ]
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get("/feed")
def opinions_feed(
    scope: str = Query(default="all", pattern="^(all|friends|mine)$"),
    q: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Community Opinions Wall with STRICT BACKEND-ENFORCED ANONYMITY.
    - Non-friends NEVER receive author_id, author_username, display_name, or avatar metadata.
    - Search `q` only filters title & content so callers cannot probe anonymous authorship.
    """
    friend_ids = get_friend_ids(db, current_user.id)
    base_filter = [Opinion.status == "published"]
    if scope == "mine":
        base_filter.append(Opinion.author_id == current_user.id)
    elif scope == "friends":
        if not friend_ids:
            return {"items": [], "total": 0, "limit": limit, "offset": offset}
        base_filter.append(Opinion.author_id.in_(friend_ids))

    if q and q.strip():
        pattern = f"%{q.strip().lower()}%"
        base_filter.append(
            or_(
                func.lower(Opinion.title).like(pattern),
                func.lower(Opinion.content).like(pattern),
            )
        )

    total = db.scalar(select(func.count(Opinion.id)).where(*base_filter)) or 0
    rows = db.execute(
        select(Opinion, Profile)
        .join(Profile, Profile.id == Opinion.author_id)
        .where(*base_filter)
        .order_by(func.coalesce(Opinion.published_at, Opinion.created_at).desc())
        .limit(limit)
        .offset(offset)
    ).all()

    reactions_map = get_reaction_summary(db, "opinion", [o.id for o, _ in rows], current_user.id)
    items = [
        serialize_opinion_or_thought(
            item=o,
            content_type="opinion",
            author_profile=author,
            viewer_id=current_user.id,
            friend_ids=friend_ids,
            share_count=count_active_shares(db, "opinion", o.id) if o.author_id == current_user.id else 0,
            reactions=reactions_map.get(o.id),
        )
        for o, author in rows
    ]
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get("/{opinion_id}")
def get_opinion(
    opinion_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.execute(
        select(Opinion, Profile)
        .join(Profile, Profile.id == Opinion.author_id)
        .where(Opinion.id == opinion_id)
    ).first()
    if row is None:
        raise not_found("Opinion")
    opinion, author = row
    if not can_view_opinion(db, opinion, current_user.id):
        raise not_found("Opinion")

    friend_ids = get_friend_ids(db, current_user.id)
    direct = has_active_share(db, "opinion", opinion.id, current_user.id)
    reactions_map = get_reaction_summary(db, "opinion", [opinion.id], current_user.id)
    return serialize_opinion_or_thought(
        item=opinion,
        content_type="opinion",
        author_profile=author,
        viewer_id=current_user.id,
        friend_ids=friend_ids,
        shared_directly=direct,
        share_count=count_active_shares(db, "opinion", opinion.id) if opinion.author_id == current_user.id else 0,
        reactions=reactions_map.get(opinion.id),
    )


@router.post("", status_code=201)
def create_opinion(
    payload: OpinionCreate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Private by default — never auto-publishes.
    opinion = Opinion(
        author_id=current_user.id,
        title=payload.title.strip(),
        content=payload.content.strip(),
        note_color=payload.note_color,
        status="draft",
        visibility="private",
    )
    db.add(opinion)
    db.commit()
    db.refresh(opinion)
    return serialize_opinion_or_thought(
        item=opinion,
        content_type="opinion",
        author_profile=current_user,
        viewer_id=current_user.id,
        friend_ids=set(),
        share_count=0,
    )


@router.patch("/{opinion_id}")
def update_opinion(
    opinion_id: str,
    payload: OpinionUpdate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    opinion = db.execute(select(Opinion).where(Opinion.id == opinion_id)).scalar_one_or_none()
    if opinion is None or opinion.author_id != current_user.id:
        raise not_found("Opinion")

    if payload.title is not None:
        opinion.title = payload.title.strip()
    if payload.content is not None:
        opinion.content = payload.content.strip()
    if payload.note_color is not None:
        opinion.note_color = payload.note_color
    db.commit()
    db.refresh(opinion)
    reactions_map = get_reaction_summary(db, "opinion", [opinion.id], current_user.id)
    return serialize_opinion_or_thought(
        item=opinion,
        content_type="opinion",
        author_profile=current_user,
        viewer_id=current_user.id,
        friend_ids=set(),
        share_count=count_active_shares(db, "opinion", opinion.id),
        reactions=reactions_map.get(opinion.id),
    )


@router.post("/{opinion_id}/publish")
def publish_opinion(
    opinion_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    opinion = db.execute(select(Opinion).where(Opinion.id == opinion_id)).scalar_one_or_none()
    if opinion is None or opinion.author_id != current_user.id:
        raise not_found("Opinion")

    opinion.status = "published"
    opinion.visibility = "public"
    if opinion.published_at is None:
        opinion.published_at = utcnow()
    db.commit()
    db.refresh(opinion)
    reactions_map = get_reaction_summary(db, "opinion", [opinion.id], current_user.id)
    return serialize_opinion_or_thought(
        item=opinion,
        content_type="opinion",
        author_profile=current_user,
        viewer_id=current_user.id,
        friend_ids=set(),
        share_count=count_active_shares(db, "opinion", opinion.id),
        reactions=reactions_map.get(opinion.id),
    )


@router.post("/{opinion_id}/unpublish")
def unpublish_opinion(
    opinion_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    opinion = db.execute(select(Opinion).where(Opinion.id == opinion_id)).scalar_one_or_none()
    if opinion is None or opinion.author_id != current_user.id:
        raise not_found("Opinion")

    share_count = count_active_shares(db, "opinion", opinion.id)
    opinion.status = "draft"
    opinion.visibility = "shared" if share_count > 0 else "private"
    db.commit()
    db.refresh(opinion)
    reactions_map = get_reaction_summary(db, "opinion", [opinion.id], current_user.id)
    return serialize_opinion_or_thought(
        item=opinion,
        content_type="opinion",
        author_profile=current_user,
        viewer_id=current_user.id,
        friend_ids=set(),
        share_count=share_count,
        reactions=reactions_map.get(opinion.id),
    )


@router.delete("/{opinion_id}", response_model=MessageResponse)
def delete_opinion(
    opinion_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    opinion = db.execute(select(Opinion).where(Opinion.id == opinion_id)).scalar_one_or_none()
    if opinion is None or opinion.author_id != current_user.id:
        raise not_found("Opinion")

    db.execute(
        delete(ContentShare).where(
            ContentShare.content_type == "opinion", ContentShare.content_id == opinion.id
        )
    )
    db.execute(
        delete(ContentReaction).where(
            ContentReaction.content_type == "opinion", ContentReaction.content_id == opinion.id
        )
    )
    db.delete(opinion)
    db.commit()
    return MessageResponse(message="Opinion deleted.")


@router.post("/{opinion_id}/reactions")
def toggle_opinion_reaction(
    opinion_id: str,
    payload: ReactionToggleRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    opinion = db.execute(select(Opinion).where(Opinion.id == opinion_id)).scalar_one_or_none()
    if opinion is None or not can_view_opinion(db, opinion, current_user.id):
        raise not_found("Opinion")

    existing = db.execute(
        select(ContentReaction).where(
            ContentReaction.user_id == current_user.id,
            ContentReaction.content_type == "opinion",
            ContentReaction.content_id == opinion.id,
            ContentReaction.reaction == payload.reaction,
        )
    ).scalar_one_or_none()
    if existing:
        db.delete(existing)
    else:
        db.add(
            ContentReaction(
                user_id=current_user.id,
                content_type="opinion",
                content_id=opinion.id,
                reaction=payload.reaction,
            )
        )
    db.commit()
    return get_reaction_summary(db, "opinion", [opinion.id], current_user.id)[opinion.id]
