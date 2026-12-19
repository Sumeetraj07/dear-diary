from __future__ import annotations

from datetime import timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import and_, delete, func, or_, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.deps import get_current_user
from app.core.errors import bad_request, conflict, forbidden, not_found
from app.core.privacy import are_friends
from app.core.realtime import notification_hub
from app.core.security import ensure_utc_iso, generate_opaque_token, normalize_username
from app.core.storage import get_authorized_media_url
from app.database import get_db
from app.models import FriendRequest, Friendship, InviteLink, Notification, Profile, utcnow
from app.schemas.common import MessageResponse
from app.schemas.friends import (
    FriendRequestCreate,
    FriendRequestResponse,
    FriendResponse,
    InviteCreateRequest,
    InvitePublicInfoResponse,
    InviteResponse,
)

router = APIRouter(prefix="/friends", tags=["friends"])


def _avatar_url(profile: Profile, viewer_id: str) -> str | None:
    if not profile.avatar_path:
        return None
    return get_authorized_media_url(
        storage_path=profile.avatar_path,
        viewer_id=viewer_id,
        content_type="avatar",
        content_id=profile.id,
    )


@router.get("", response_model=list[FriendResponse])
def list_friends(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(Friendship, Profile)
        .join(Profile, Profile.id == Friendship.friend_id)
        .where(Friendship.user_id == current_user.id)
        .order_by(Profile.username.asc())
    ).all()
    return [
        FriendResponse(
            id=profile.id,
            username=profile.username,
            display_name=profile.display_name,
            avatar_url=_avatar_url(profile, current_user.id),
            bio=profile.bio,
            friends_since=ensure_utc_iso(fs.created_at) or "",
        )
        for fs, profile in rows
    ]


@router.get("/requests", response_model=dict)
def list_friend_requests(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    incoming_rows = db.execute(
        select(FriendRequest, Profile)
        .join(Profile, Profile.id == FriendRequest.sender_id)
        .where(
            FriendRequest.receiver_id == current_user.id,
            FriendRequest.status == "pending",
        )
        .order_by(FriendRequest.created_at.desc())
    ).all()
    outgoing_rows = db.execute(
        select(FriendRequest, Profile)
        .join(Profile, Profile.id == FriendRequest.receiver_id)
        .where(
            FriendRequest.sender_id == current_user.id,
            FriendRequest.status == "pending",
        )
        .order_by(FriendRequest.created_at.desc())
    ).all()

    return {
        "incoming": [
            FriendRequestResponse(
                id=fr.id,
                direction="incoming",
                status=fr.status,
                other_user_id=p.id,
                other_username=p.username,
                other_display_name=p.display_name,
                other_avatar_url=_avatar_url(p, current_user.id),
                created_at=ensure_utc_iso(fr.created_at) or "",
            )
            for fr, p in incoming_rows
        ],
        "outgoing": [
            FriendRequestResponse(
                id=fr.id,
                direction="outgoing",
                status=fr.status,
                other_user_id=p.id,
                other_username=p.username,
                other_display_name=p.display_name,
                other_avatar_url=_avatar_url(p, current_user.id),
                created_at=ensure_utc_iso(fr.created_at) or "",
            )
            for fr, p in outgoing_rows
        ],
    }


@router.post("/requests", response_model=FriendRequestResponse, status_code=201)
def send_friend_request(
    payload: FriendRequestCreate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    username = normalize_username(payload.username)
    target = db.execute(
        select(Profile).where(func.lower(Profile.username) == username)
    ).scalar_one_or_none()
    if target is None:
        raise not_found("User with that username")
    if target.id == current_user.id:
        raise bad_request("self_request", "You cannot send a friend request to yourself.")
    if are_friends(db, current_user.id, target.id):
        raise conflict("already_friends", f"You are already friends with @{target.username}.")

    existing_sent = db.execute(
        select(FriendRequest).where(
            FriendRequest.sender_id == current_user.id,
            FriendRequest.receiver_id == target.id,
            FriendRequest.status == "pending",
        )
    ).scalar_one_or_none()
    if existing_sent:
        raise conflict("request_exists", f"You already sent a friend request to @{target.username}.")

    existing_incoming = db.execute(
        select(FriendRequest).where(
            FriendRequest.sender_id == target.id,
            FriendRequest.receiver_id == current_user.id,
            FriendRequest.status == "pending",
        )
    ).scalar_one_or_none()
    if existing_incoming:
        raise conflict(
            "incoming_request_exists",
            f"@{target.username} has already sent you a friend request. Check your incoming requests.",
        )

    fr = FriendRequest(
        sender_id=current_user.id,
        receiver_id=target.id,
        status="pending",
    )
    notif = Notification(
        recipient_id=target.id,
        sender_id=current_user.id,
        notification_type="friend_request",
        title=f"@{current_user.username} sent you a friend request",
        message="Accept to see each other's usernames on published opinions and connect.",
        related_content_type="friend_request",
        related_content_id=None,
    )
    db.add(fr)
    db.flush()
    notif.related_content_id = fr.id
    db.add(notif)
    db.commit()
    db.refresh(fr)

    notification_hub.publish(
        target.id,
        "notification",
        {
            "id": notif.id,
            "notification_type": notif.notification_type,
            "title": notif.title,
            "sender_username": current_user.username,
        },
    )

    return FriendRequestResponse(
        id=fr.id,
        direction="outgoing",
        status=fr.status,
        other_user_id=target.id,
        other_username=target.username,
        other_display_name=target.display_name,
        other_avatar_url=_avatar_url(target, current_user.id),
        created_at=ensure_utc_iso(fr.created_at) or "",
    )


@router.post("/requests/{request_id}/accept", response_model=MessageResponse)
def accept_friend_request(
    request_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    fr = db.execute(select(FriendRequest).where(FriendRequest.id == request_id)).scalar_one_or_none()
    if fr is None:
        raise not_found("Friend request")
    if fr.receiver_id != current_user.id:
        raise forbidden("Only the recipient can accept this friend request.")
    if fr.status != "pending":
        raise conflict("request_not_pending", "This friend request is no longer pending.")

    now = utcnow()
    fr.status = "accepted"
    fr.responded_at = now

    if not are_friends(db, current_user.id, fr.sender_id):
        db.add(Friendship(user_id=current_user.id, friend_id=fr.sender_id, created_at=now))
        db.add(Friendship(user_id=fr.sender_id, friend_id=current_user.id, created_at=now))

    notif = Notification(
        recipient_id=fr.sender_id,
        sender_id=current_user.id,
        notification_type="friend_accepted",
        title=f"@{current_user.username} accepted your friend request",
        message="You are now friends! Their published opinions will now show their username.",
        related_content_type="profile",
        related_content_id=current_user.id,
    )
    db.add(notif)
    db.commit()

    notification_hub.publish(
        fr.sender_id,
        "notification",
        {
            "id": notif.id,
            "notification_type": notif.notification_type,
            "title": notif.title,
            "sender_username": current_user.username,
        },
    )
    return MessageResponse(message="Friend request accepted.")


@router.post("/requests/{request_id}/reject", response_model=MessageResponse)
def reject_friend_request(
    request_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    fr = db.execute(select(FriendRequest).where(FriendRequest.id == request_id)).scalar_one_or_none()
    if fr is None:
        raise not_found("Friend request")
    if fr.receiver_id != current_user.id:
        raise forbidden("Only the recipient can reject this friend request.")
    if fr.status != "pending":
        raise conflict("request_not_pending", "This friend request is no longer pending.")

    fr.status = "rejected"
    fr.responded_at = utcnow()
    db.commit()
    return MessageResponse(message="Friend request declined.")


@router.delete("/requests/{request_id}", response_model=MessageResponse)
def cancel_friend_request(
    request_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    fr = db.execute(select(FriendRequest).where(FriendRequest.id == request_id)).scalar_one_or_none()
    if fr is None:
        raise not_found("Friend request")
    if fr.sender_id != current_user.id:
        raise forbidden("Only the sender can cancel this friend request.")
    if fr.status != "pending":
        raise conflict("request_not_pending", "This friend request is no longer pending.")

    fr.status = "cancelled"
    fr.responded_at = utcnow()
    db.commit()
    return MessageResponse(message="Friend request cancelled.")


@router.delete("/{friend_user_id}", response_model=MessageResponse)
def remove_friend(
    friend_user_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    result = db.execute(
        delete(Friendship).where(
            or_(
                and_(Friendship.user_id == current_user.id, Friendship.friend_id == friend_user_id),
                and_(Friendship.user_id == friend_user_id, Friendship.friend_id == current_user.id),
            )
        )
    )
    db.commit()
    if result.rowcount == 0:
        raise not_found("Friendship")
    return MessageResponse(message="Friend removed.")


@router.post("/invites", response_model=InviteResponse, status_code=201)
def create_invite_link(
    payload: InviteCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    token = generate_opaque_token(24)
    expires_at = utcnow() + timedelta(days=payload.expires_days)
    invite = InviteLink(
        token=token,
        inviter_id=current_user.id,
        note=payload.note.strip(),
        expires_at=expires_at,
    )
    db.add(invite)
    db.commit()
    url = f"{settings.frontend_url.rstrip('/')}/invite/{token}"
    return InviteResponse(
        token=token,
        invite_url=url,
        expires_at=ensure_utc_iso(expires_at) or "",
        note=invite.note,
    )


@router.get("/invites/{token}", response_model=InvitePublicInfoResponse)
def inspect_invite_link(token: str, db: Session = Depends(get_db)):
    """Public endpoint — NEVER exposes any private content, stories, pages, or emails."""
    invite = db.execute(
        select(InviteLink, Profile)
        .join(Profile, Profile.id == InviteLink.inviter_id)
        .where(InviteLink.token == token.strip())
    ).first()
    if invite is None:
        return InvitePublicInfoResponse(valid=False)
    row, inviter = invite
    exp = row.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if row.used_by is not None or exp < utcnow():
        return InvitePublicInfoResponse(valid=False)
    return InvitePublicInfoResponse(
        valid=True,
        inviter_username=inviter.username,
        inviter_display_name=inviter.display_name,
        note=row.note,
        expires_at=ensure_utc_iso(exp),
    )
