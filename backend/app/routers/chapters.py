from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.core.errors import bad_request, not_found
from app.database import get_db
from app.models import Chapter, Profile, Story, utcnow
from app.routers.stories import serialize_chapter
from app.schemas.common import MessageResponse
from app.schemas.stories import ChapterCreate, ChapterReorderRequest, ChapterUpdate

router = APIRouter(prefix="/stories/{story_id}/chapters", tags=["chapters"])


def _owned_story(db: Session, story_id: str, user_id: str) -> Story:
    story = db.execute(select(Story).where(Story.id == story_id)).scalar_one_or_none()
    if story is None or story.author_id != user_id:
        raise not_found("Story")
    return story


@router.post("", status_code=201)
def add_chapter(
    story_id: str,
    payload: ChapterCreate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Adding/saving a chapter NEVER auto-publishes the parent story.
    story = _owned_story(db, story_id, current_user.id)
    if payload.chapter_order is None:
        max_order = db.scalar(
            select(func.coalesce(func.max(Chapter.chapter_order), -1)).where(Chapter.story_id == story.id)
        )
        next_order = int(max_order) + 1
    else:
        next_order = payload.chapter_order

    ch = Chapter(
        story_id=story.id,
        title=payload.title.strip(),
        content=payload.content,
        chapter_order=next_order,
    )
    story.updated_at = utcnow()
    db.add(ch)
    db.commit()
    db.refresh(ch)
    return serialize_chapter(ch)


@router.patch("/{chapter_id}")
def update_chapter(
    story_id: str,
    chapter_id: str,
    payload: ChapterUpdate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    story = _owned_story(db, story_id, current_user.id)
    ch = db.execute(
        select(Chapter).where(Chapter.id == chapter_id, Chapter.story_id == story.id)
    ).scalar_one_or_none()
    if ch is None:
        raise not_found("Chapter")

    if payload.title is not None:
        ch.title = payload.title.strip()
    if payload.content is not None:
        ch.content = payload.content
    story.updated_at = utcnow()
    db.commit()
    db.refresh(ch)
    return serialize_chapter(ch)


@router.delete("/{chapter_id}", response_model=MessageResponse)
def delete_chapter(
    story_id: str,
    chapter_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    story = _owned_story(db, story_id, current_user.id)
    ch = db.execute(
        select(Chapter).where(Chapter.id == chapter_id, Chapter.story_id == story.id)
    ).scalar_one_or_none()
    if ch is None:
        raise not_found("Chapter")

    db.delete(ch)
    db.flush()
    remaining = (
        db.execute(
            select(Chapter)
            .where(Chapter.story_id == story.id)
            .order_by(Chapter.chapter_order.asc(), Chapter.created_at.asc())
        )
        .scalars()
        .all()
    )
    for idx, row in enumerate(remaining):
        row.chapter_order = idx
    story.updated_at = utcnow()
    db.commit()
    return MessageResponse(message="Chapter deleted.")


@router.put("/reorder")
def reorder_chapters(
    story_id: str,
    payload: ChapterReorderRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    story = _owned_story(db, story_id, current_user.id)
    chapters = db.execute(select(Chapter).where(Chapter.story_id == story.id)).scalars().all()
    by_id = {c.id: c for c in chapters}
    requested = payload.chapter_ids

    if len(set(requested)) != len(requested) or set(requested) != set(by_id.keys()):
        raise bad_request(
            "invalid_chapter_order",
            "chapter_ids must include every chapter belonging to this story exactly once.",
        )

    for idx, cid in enumerate(requested):
        by_id[cid].chapter_order = idx
    story.updated_at = utcnow()
    db.commit()
    ordered = sorted(chapters, key=lambda c: c.chapter_order)
    return [serialize_chapter(c) for c in ordered]
