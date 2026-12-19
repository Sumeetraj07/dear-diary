from __future__ import annotations

from fastapi import APIRouter, Depends, File, Query, UploadFile
from sqlalchemy import and_, delete, func, select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.core.errors import bad_request, not_found
from app.core.privacy import can_view_page, count_active_shares
from app.core.security import ensure_utc_iso
from app.core.storage import (
    delete_stored_image,
    get_authorized_media_url,
    save_image_bytes,
    validate_image_upload,
)
from app.database import get_db
from app.models import ContentShare, MemoryPage, PageImage, Profile, utcnow
from app.schemas.common import MessageResponse
from app.schemas.pages import PageCreate, PageImageReorderRequest, PageImageUpdate, PageUpdate

router = APIRouter(prefix="/pages", tags=["pages"])


def serialize_page_image(img: PageImage, page_id: str, viewer_id: str) -> dict:
    return {
        "id": img.id,
        "page_id": img.page_id,
        "url": get_authorized_media_url(
            storage_path=img.storage_path,
            viewer_id=viewer_id,
            content_type="page_image",
            content_id=page_id,
        ),
        "original_filename": img.original_filename,
        "mime_type": img.mime_type,
        "file_size": img.file_size,
        "caption": img.caption,
        "image_order": img.image_order,
        "created_at": ensure_utc_iso(img.created_at),
    }


def serialize_page(
    db: Session,
    page: MemoryPage,
    author: Profile,
    viewer_id: str,
    *,
    include_all_images: bool = True,
) -> dict:
    is_owner = page.author_id == viewer_id
    ordered_imgs = sorted(page.images, key=lambda i: (i.image_order, i.created_at))
    images_out = [
        serialize_page_image(img, page.id, viewer_id)
        for img in (ordered_imgs if include_all_images else ordered_imgs[:1])
    ]
    payload: dict = {
        "id": page.id,
        "title": page.title,
        "description": page.description,
        "memory_date": page.memory_date.isoformat() if page.memory_date else None,
        "tags": page.tags if isinstance(page.tags, list) else [],
        "paper_color": page.paper_color,
        "status": page.status,
        "visibility": page.visibility,
        "is_owner": is_owner,
        "author_username": author.username,
        "author_display_name": author.display_name,
        "image_count": len(ordered_imgs),
        "cover_url": images_out[0]["url"] if images_out else None,
        "images": images_out if include_all_images else [],
        "published_at": ensure_utc_iso(page.published_at),
        "created_at": ensure_utc_iso(page.created_at),
        "updated_at": ensure_utc_iso(page.updated_at),
    }
    if is_owner:
        payload["share_count"] = count_active_shares(db, "page", page.id)
    return payload


@router.get("/mine")
def list_my_pages(
    status: str | None = Query(default=None, pattern="^(draft|published)$"),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(MemoryPage).where(MemoryPage.author_id == current_user.id)
    count_stmt = select(func.count(MemoryPage.id)).where(MemoryPage.author_id == current_user.id)
    if status:
        stmt = stmt.where(MemoryPage.status == status)
        count_stmt = count_stmt.where(MemoryPage.status == status)
    total = db.scalar(count_stmt) or 0
    rows = (
        db.execute(stmt.order_by(MemoryPage.updated_at.desc()).limit(limit).offset(offset))
        .scalars()
        .all()
    )
    items = [serialize_page(db, p, current_user, current_user.id, include_all_images=False) for p in rows]
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get("/shared")
def list_shared_pages(
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    base_join = (
        select(MemoryPage, Profile, ContentShare.created_at)
        .join(
            ContentShare,
            and_(
                ContentShare.content_type == "page",
                ContentShare.content_id == MemoryPage.id,
                ContentShare.recipient_id == current_user.id,
                ContentShare.revoked_at.is_(None),
            ),
        )
        .join(Profile, Profile.id == MemoryPage.author_id)
    )
    total = db.scalar(select(func.count()).select_from(base_join.subquery())) or 0
    rows = db.execute(base_join.order_by(ContentShare.created_at.desc()).limit(limit).offset(offset)).all()
    items = []
    for p, author, shared_at in rows:
        data = serialize_page(db, p, author, current_user.id, include_all_images=False)
        data["shared_at"] = ensure_utc_iso(shared_at)
        items.append(data)
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get("/public")
def list_public_pages(
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    filt = and_(MemoryPage.status == "published", MemoryPage.visibility == "public")
    total = db.scalar(select(func.count(MemoryPage.id)).where(filt)) or 0
    rows = db.execute(
        select(MemoryPage, Profile)
        .join(Profile, Profile.id == MemoryPage.author_id)
        .where(filt)
        .order_by(func.coalesce(MemoryPage.published_at, MemoryPage.created_at).desc())
        .limit(limit)
        .offset(offset)
    ).all()
    items = [serialize_page(db, p, author, current_user.id, include_all_images=False) for p, author in rows]
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.post("", status_code=201)
def create_page(
    payload: PageCreate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    page = MemoryPage(
        author_id=current_user.id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        memory_date=payload.memory_date,
        tags=payload.tags,
        paper_color=payload.paper_color,
        status="draft",
        visibility="private",
    )
    db.add(page)
    db.commit()
    db.refresh(page)
    return serialize_page(db, page, current_user, current_user.id, include_all_images=True)


@router.get("/{page_id}")
def get_page(
    page_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.execute(
        select(MemoryPage, Profile)
        .join(Profile, Profile.id == MemoryPage.author_id)
        .where(MemoryPage.id == page_id)
    ).first()
    if row is None:
        raise not_found("Memory page")
    page, author = row
    if not can_view_page(db, page, current_user.id):
        raise not_found("Memory page")
    return serialize_page(db, page, author, current_user.id, include_all_images=True)


@router.patch("/{page_id}")
def update_page(
    page_id: str,
    payload: PageUpdate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    page = db.execute(select(MemoryPage).where(MemoryPage.id == page_id)).scalar_one_or_none()
    if page is None or page.author_id != current_user.id:
        raise not_found("Memory page")

    if payload.title is not None:
        page.title = payload.title.strip()
    if payload.description is not None:
        page.description = payload.description.strip()
    if "memory_date" in payload.model_fields_set:
        page.memory_date = payload.memory_date
    if payload.tags is not None:
        page.tags = payload.tags
    if payload.paper_color is not None:
        page.paper_color = payload.paper_color
    if payload.visibility is not None:
        if payload.visibility == "public" and page.status != "published":
            page.visibility = "private"
        else:
            page.visibility = payload.visibility
    page.updated_at = utcnow()
    db.commit()
    db.refresh(page)
    return serialize_page(db, page, current_user, current_user.id, include_all_images=True)


@router.post("/{page_id}/publish")
def publish_page(
    page_id: str,
    visibility: str = Query(default="public", pattern="^(private|shared|public)$"),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    page = db.execute(select(MemoryPage).where(MemoryPage.id == page_id)).scalar_one_or_none()
    if page is None or page.author_id != current_user.id:
        raise not_found("Memory page")

    page.status = "published"
    page.visibility = visibility
    if page.published_at is None:
        page.published_at = utcnow()
    page.updated_at = utcnow()
    db.commit()
    db.refresh(page)
    return serialize_page(db, page, current_user, current_user.id, include_all_images=True)


@router.post("/{page_id}/unpublish")
def unpublish_page(
    page_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    page = db.execute(select(MemoryPage).where(MemoryPage.id == page_id)).scalar_one_or_none()
    if page is None or page.author_id != current_user.id:
        raise not_found("Memory page")

    share_count = count_active_shares(db, "page", page.id)
    page.status = "draft"
    page.visibility = "shared" if share_count > 0 else "private"
    page.updated_at = utcnow()
    db.commit()
    db.refresh(page)
    return serialize_page(db, page, current_user, current_user.id, include_all_images=True)


@router.delete("/{page_id}", response_model=MessageResponse)
def delete_page(
    page_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    page = db.execute(select(MemoryPage).where(MemoryPage.id == page_id)).scalar_one_or_none()
    if page is None or page.author_id != current_user.id:
        raise not_found("Memory page")

    paths = [img.storage_path for img in page.images]
    db.execute(
        delete(ContentShare).where(
            ContentShare.content_type == "page", ContentShare.content_id == page.id
        )
    )
    db.delete(page)
    db.commit()
    for p in paths:
        delete_stored_image(p)
    return MessageResponse(message="Memory page deleted.")


@router.post("/{page_id}/images", status_code=201)
async def upload_page_images(
    page_id: str,
    files: list[UploadFile] = File(...),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    page = db.execute(select(MemoryPage).where(MemoryPage.id == page_id)).scalar_one_or_none()
    if page is None or page.author_id != current_user.id:
        raise not_found("Memory page")
    if not files:
        raise bad_request("no_files", "Select at least one image to upload.")
    if len(files) > 20:
        raise bad_request("too_many_files", "You can upload up to 20 images at once.")

    # Validate ALL images before writing anything to storage or DB
    validated: list[tuple[bytes, str, str, str]] = []
    for uf in files:
        raw = await uf.read()
        ext, canonical_mime = validate_image_upload(raw, uf.content_type)
        safe_orig = (uf.filename or "image")[:200]
        validated.append((raw, ext, canonical_mime, safe_orig))

    next_order = int(
        db.scalar(
            select(func.coalesce(func.max(PageImage.image_order), -1)).where(PageImage.page_id == page.id)
        )
        or -1
    ) + 1

    saved_paths: list[str] = []
    created_rows: list[PageImage] = []
    try:
        for idx, (raw, ext, canonical_mime, safe_orig) in enumerate(validated):
            storage_path = save_image_bytes(
                owner_id=current_user.id,
                folder=f"pages/{page.id}",
                data=raw,
                ext=ext,
                mime_type=canonical_mime,
            )
            saved_paths.append(storage_path)
            img = PageImage(
                page_id=page.id,
                storage_path=storage_path,
                original_filename=safe_orig,
                mime_type=canonical_mime,
                file_size=len(raw),
                caption="",
                image_order=next_order + idx,
            )
            db.add(img)
            created_rows.append(img)
        page.updated_at = utcnow()
        db.commit()
    except Exception:
        db.rollback()
        for sp in saved_paths:
            delete_stored_image(sp)
        raise

    for row in created_rows:
        db.refresh(row)
    return [serialize_page_image(img, page.id, current_user.id) for img in created_rows]


@router.patch("/{page_id}/images/{image_id}")
def update_page_image_caption(
    page_id: str,
    image_id: str,
    payload: PageImageUpdate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    page = db.execute(select(MemoryPage).where(MemoryPage.id == page_id)).scalar_one_or_none()
    if page is None or page.author_id != current_user.id:
        raise not_found("Memory page")
    img = db.execute(
        select(PageImage).where(PageImage.id == image_id, PageImage.page_id == page.id)
    ).scalar_one_or_none()
    if img is None:
        raise not_found("Image")

    img.caption = payload.caption.strip()
    page.updated_at = utcnow()
    db.commit()
    db.refresh(img)
    return serialize_page_image(img, page.id, current_user.id)


@router.put("/{page_id}/images/reorder")
def reorder_page_images(
    page_id: str,
    payload: PageImageReorderRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    page = db.execute(select(MemoryPage).where(MemoryPage.id == page_id)).scalar_one_or_none()
    if page is None or page.author_id != current_user.id:
        raise not_found("Memory page")
    images = db.execute(select(PageImage).where(PageImage.page_id == page.id)).scalars().all()
    by_id = {i.id: i for i in images}
    if len(set(payload.image_ids)) != len(payload.image_ids) or set(payload.image_ids) != set(by_id.keys()):
        raise bad_request(
            "invalid_image_order",
            "image_ids must include every image belonging to this page exactly once.",
        )

    for idx, iid in enumerate(payload.image_ids):
        by_id[iid].image_order = idx
    page.updated_at = utcnow()
    db.commit()
    ordered = sorted(images, key=lambda i: i.image_order)
    return [serialize_page_image(img, page.id, current_user.id) for img in ordered]


@router.delete("/{page_id}/images/{image_id}", response_model=MessageResponse)
def delete_page_image(
    page_id: str,
    image_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    page = db.execute(select(MemoryPage).where(MemoryPage.id == page_id)).scalar_one_or_none()
    if page is None or page.author_id != current_user.id:
        raise not_found("Memory page")
    img = db.execute(
        select(PageImage).where(PageImage.id == image_id, PageImage.page_id == page.id)
    ).scalar_one_or_none()
    if img is None:
        raise not_found("Image")

    storage_path = img.storage_path
    db.delete(img)
    db.flush()
    remaining = (
        db.execute(
            select(PageImage)
            .where(PageImage.page_id == page.id)
            .order_by(PageImage.image_order.asc(), PageImage.created_at.asc())
        )
        .scalars()
        .all()
    )
    for idx, row in enumerate(remaining):
        row.image_order = idx
    page.updated_at = utcnow()
    db.commit()
    delete_stored_image(storage_path)
    return MessageResponse(message="Image deleted.")
