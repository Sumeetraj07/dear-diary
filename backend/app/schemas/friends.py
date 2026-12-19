from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class FriendRequestCreate(BaseModel):
    username: str = Field(min_length=3, max_length=30)


class FriendRequestResponse(BaseModel):
    id: str
    direction: str  # "incoming" | "outgoing"
    status: str
    other_user_id: str
    other_username: str
    other_display_name: str
    other_avatar_url: Optional[str] = None
    created_at: str


class FriendResponse(BaseModel):
    id: str
    username: str
    display_name: str
    avatar_url: Optional[str] = None
    bio: str = ""
    friends_since: str


class InviteCreateRequest(BaseModel):
    note: str = Field(default="", max_length=280)
    expires_days: int = Field(default=14, ge=1, le=90)


class InviteResponse(BaseModel):
    token: str
    invite_url: str
    expires_at: str
    note: str = ""


class InvitePublicInfoResponse(BaseModel):
    valid: bool
    inviter_username: Optional[str] = None
    inviter_display_name: Optional[str] = None
    note: Optional[str] = None
    expires_at: Optional[str] = None
