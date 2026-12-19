from __future__ import annotations

import asyncio

import jwt
from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.core.errors import not_found, unauthorized
from app.core.realtime import notification_hub
from app.core.security import create_stream_token, decode_stream_token, ensure_utc_iso
from app.database import get_db
from app.models import Notification, Profile
from app.schemas.common import MessageResponse

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("")
def list_notifications(
    unread_only: bool = Query(default=False),
    limit: int = Query(default=40, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    base_filter = [Notification.recipient_id == current_user.id]
    if unread_only:
        base_filter.append(Notification.is_read.is_(False))

    total = db.scalar(select(func.count(Notification.id)).where(*base_filter)) or 0
    unread_count = (
        db.scalar(
            select(func.count(Notification.id)).where(
                Notification.recipient_id == current_user.id,
                Notification.is_read.is_(False),
            )
        )
        or 0
    )

    rows = db.execute(
        select(Notification, Profile)
        .outerjoin(Profile, Profile.id == Notification.sender_id)
        .where(*base_filter)
        .order_by(Notification.created_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()

    items = [
        {
            "id": n.id,
            "notification_type": n.notification_type,
            "title": n.title,
            "message": n.message,
            "sender_username": sender.username if sender else None,
            "sender_display_name": sender.display_name if sender else None,
            "related_content_type": n.related_content_type,
            "related_content_id": n.related_content_id,
            "is_read": n.is_read,
            "created_at": ensure_utc_iso(n.created_at),
        }
        for n, sender in rows
    ]
    return {
        "items": items,
        "total": total,
        "unread_count": unread_count,
        "limit": limit,
        "offset": offset,
    }


@router.post("/{notification_id}/read", response_model=MessageResponse)
def mark_notification_read(
    notification_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = db.execute(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.recipient_id == current_user.id,
        )
    ).scalar_one_or_none()
    if notif is None:
        raise not_found("Notification")
    notif.is_read = True
    db.commit()
    return MessageResponse(message="Notification marked as read.")


@router.post("/read-all", response_model=MessageResponse)
def mark_all_read(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.execute(
        update(Notification)
        .where(Notification.recipient_id == current_user.id, Notification.is_read.is_(False))
        .values(is_read=True)
    )
    db.commit()
    return MessageResponse(message="All notifications marked as read.")


@router.post("/stream-token")
def issue_stream_token(current_user: Profile = Depends(get_current_user)):
    return {"token": create_stream_token(current_user.id)}


@router.get("/stream")
async def notifications_stream(token: str = Query(..., min_length=10)):
    try:
        payload = decode_stream_token(token)
    except jwt.InvalidTokenError:
        raise unauthorized("Invalid notification stream token.")
    user_id = str(payload["sub"])

    q = notification_hub.subscribe(user_id)

    async def event_generator():
        try:
            yield "event: connected\ndata: {}\n\n"
            while True:
                try:
                    msg = await asyncio.wait_for(q.get(), timeout=25.0)
                    yield msg
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        except asyncio.CancelledError:
            pass
        finally:
            notification_hub.unsubscribe(user_id, q)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
