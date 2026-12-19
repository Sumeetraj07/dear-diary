from __future__ import annotations

from fastapi import APIRouter, Depends, File, Query, UploadFile
from sqlalchemy import and_, delete, func, select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.core.errors import not_found
from app.core.privacy import can_view_story, count_active_shares
from app.core.security import ensure_utc_iso
from app.core.storage import (
    delete_stored_image,
    get_authorized_media_url,
    save_image_bytes,
    validate_image_upload,
)
from app.database import get_db
from app.models import ContentShare, Profile, Story, utcnow
from app.schemas.common import MessageResponse
from app.schemas.stories import StoryCreate, StoryPublishRequest, StoryUpdate

router = APIRouter(prefix="/stories", tags=["stories"])


def serialize_chapter(ch) -> dict:
    return {
        "id": ch.id,
        "story_id": ch.story_id,
        "title": ch.title,
        "content": ch.content,
        "chapter_order": ch.chapter_order,
        "created_at": ensure_utc_iso(ch.created_at),
        "updated_at": ensure_utc_iso(ch.updated_at),
    }


def serialize_story(
    db: Session,
    story: Story,
    author: Profile,
    viewer_id: str,
    *,
    include_chapters: bool = False,
) -> dict:
    is_owner = story.author_id == viewer_id
    share_count = count_active_shares(db, "story", story.id) if is_owner else 0
    cover_url = (
        get_authorized_media_url(
            storage_path=story.cover_image,
            viewer_id=viewer_id,
            content_type="story_cover",
            content_id=story.id,
        )
        if story.cover_image
        else None
    )
    payload: dict = {
        "id": story.id,
        "title": story.title,
        "description": story.description,
        "cover_image_url": cover_url,
        "status": story.status,
        "visibility": story.visibility,
        "is_owner": is_owner,
        "author_username": author.username,
        "author_display_name": author.display_name,
        "chapter_count": len(story.chapters),
        "published_at": ensure_utc_iso(story.published_at),
        "created_at": ensure_utc_iso(story.created_at),
        "updated_at": ensure_utc_iso(story.updated_at),
    }
    if is_owner:
        payload["share_count"] = share_count
    if include_chapters:
        ordered = sorted(story.chapters, key=lambda c: (c.chapter_order, c.created_at))
        payload["chapters"] = [serialize_chapter(ch) for ch in ordered]
    return payload


@router.get("/mine")
def list_my_stories(
    status: str | None = Query(default=None, pattern="^(draft|published)$"),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(Story).where(Story.author_id == current_user.id)
    count_stmt = select(func.count(Story.id)).where(Story.author_id == current_user.id)
    if status:
        stmt = stmt.where(Story.status == status)
        count_stmt = count_stmt.where(Story.status == status)
    total = db.scalar(count_stmt) or 0
    rows = db.execute(stmt.order_by(Story.updated_at.desc()).limit(limit).offset(offset)).scalars().all()
    items = [serialize_story(db, s, current_user, current_user.id) for s in rows]
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get("/shared")
def list_shared_stories(
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    base_join = (
        select(Story, Profile, ContentShare.created_at)
        .join(
            ContentShare,
            and_(
                ContentShare.content_type == "story",
                ContentShare.content_id == Story.id,
                ContentShare.recipient_id == current_user.id,
                ContentShare.revoked_at.is_(None),
            ),
        )
        .join(Profile, Profile.id == Story.author_id)
    )
    total = db.scalar(select(func.count()).select_from(base_join.subquery())) or 0
    rows = db.execute(base_join.order_by(ContentShare.created_at.desc()).limit(limit).offset(offset)).all()
    items = []
    for story, author, shared_at in rows:
        data = serialize_story(db, story, author, current_user.id)
        data["shared_at"] = ensure_utc_iso(shared_at)
        items.append(data)
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get("/public")
def list_public_stories(
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    filt = and_(Story.status == "published", Story.visibility == "public")
    total = db.scalar(select(func.count(Story.id)).where(filt)) or 0
    rows = db.execute(
        select(Story, Profile)
        .join(Profile, Profile.id == Story.author_id)
        .where(filt)
        .order_by(func.coalesce(Story.published_at, Story.created_at).desc())
        .limit(limit)
        .offset(offset)
    ).all()
    items = [serialize_story(db, s, author, current_user.id) for s, author in rows]
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.post("", status_code=201)
def create_story(
    payload: StoryCreate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Private draft by default
    story = Story(
        author_id=current_user.id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        status="draft",
        visibility="private",
    )
    db.add(story)
    db.commit()
    db.refresh(story)
    return serialize_story(db, story, current_user, current_user.id, include_chapters=True)


@router.get("/{story_id}")
def get_story(
    story_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.execute(
        select(Story, Profile).join(Profile, Profile.id == Story.author_id).where(Story.id == story_id)
    ).first()
    if row is None:
        raise not_found("Story")
    story, author = row
    if not can_view_story(db, story, current_user.id):
        raise not_found("Story")
    return serialize_story(db, story, author, current_user.id, include_chapters=True)


@router.patch("/{story_id}")
def update_story(
    story_id: str,
    payload: StoryUpdate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    story = db.execute(select(Story).where(Story.id == story_id)).scalar_one_or_none()
    if story is None or story.author_id != current_user.id:
        raise not_found("Story")

    if payload.title is not None:
        story.title = payload.title.strip()
    if payload.description is not None:
        story.description = payload.description.strip()
    if payload.visibility is not None:
        # Cannot silently switch a draft to public without explicit /publish
        if payload.visibility == "public" and story.status != "published":
            story.visibility = "private"
        else:
            story.visibility = payload.visibility
    story.updated_at = utcnow()
    db.commit()
    db.refresh(story)
    return serialize_story(db, story, current_user, current_user.id, include_chapters=True)


@router.post("/{story_id}/cover")
async def upload_story_cover(
    story_id: str,
    file: UploadFile = File(...),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    story = db.execute(select(Story).where(Story.id == story_id)).scalar_one_or_none()
    if story is None or story.author_id != current_user.id:
        raise not_found("Story")

    data = await file.read()
    ext, canonical_mime = validate_image_upload(data, file.content_type)
    old_path = story.cover_image
    new_path = save_image_bytes(
        owner_id=current_user.id,
        folder=f"stories/{story.id}",
        data=data,
        ext=ext,
        mime_type=canonical_mime,
    )
    story.cover_image = new_path
    story.updated_at = utcnow()
    db.commit()
    db.refresh(story)
    if old_path and old_path != new_path:
        delete_stored_image(old_path)
    return serialize_story(db, story, current_user, current_user.id, include_chapters=True)


@router.delete("/{story_id}/cover")
def remove_story_cover(
    story_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    story = db.execute(select(Story).where(Story.id == story_id)).scalar_one_or_none()
    if story is None or story.author_id != current_user.id:
        raise not_found("Story")
    old_path = story.cover_image
    story.cover_image = None
    story.updated_at = utcnow()
    db.commit()
    db.refresh(story)
    delete_stored_image(old_path)
    return serialize_story(db, story, current_user, current_user.id, include_chapters=True)


@router.post("/{story_id}/publish")
def publish_story(
    story_id: str,
    payload: StoryPublishRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    story = db.execute(select(Story).where(Story.id == story_id)).scalar_one_or_none()
    if story is None or story.author_id != current_user.id:
        raise not_found("Story")

    story.title = payload.title.strip()
    if payload.description is not None:
        story.description = payload.description.strip()
    story.status = "published"
    story.visibility = payload.visibility
    if story.published_at is None:
        story.published_at = utcnow()
    story.updated_at = utcnow()
    db.commit()
    db.refresh(story)
    return serialize_story(db, story, current_user, current_user.id, include_chapters=True)


@router.post("/{story_id}/unpublish")
def unpublish_story(
    story_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    story = db.execute(select(Story).where(Story.id == story_id)).scalar_one_or_none()
    if story is None or story.author_id != current_user.id:
        raise not_found("Story")

    share_count = count_active_shares(db, "story", story.id)
    story.status = "draft"
    story.visibility = "shared" if share_count > 0 else "private"
    story.updated_at = utcnow()
    db.commit()
    db.refresh(story)
    return serialize_story(db, story, current_user, current_user.id, include_chapters=True)


@router.delete("/{story_id}", response_model=MessageResponse)
def delete_story(
    story_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    story = db.execute(select(Story).where(Story.id == story_id)).scalar_one_or_none()
    if story is None or story.author_id != current_user.id:
        raise not_found("Story")

    cover_path = story.cover_image
    db.execute(
        delete(ContentShare).where(
            ContentShare.content_type == "story", ContentShare.content_id == story.id
        )
    )
    db.delete(story)
    db.commit()
    delete_stored_image(cover_path)
    return MessageResponse(message="Story and all chapters deleted.")
