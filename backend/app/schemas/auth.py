from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    username: str = Field(min_length=3, max_length=30)
    display_name: str = Field(min_length=1, max_length=80)
    invite_token: Optional[str] = Field(default=None, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)


class ProfileCompleteRequest(BaseModel):
    """Used in Supabase Auth mode right after signup to claim a unique username."""
    username: str = Field(min_length=3, max_length=30)
    display_name: str = Field(min_length=1, max_length=80)
    invite_token: Optional[str] = Field(default=None, max_length=128)


class ProfileUpdateRequest(BaseModel):
    display_name: Optional[str] = Field(default=None, min_length=1, max_length=80)
    bio: Optional[str] = Field(default=None, max_length=500)
    friends_only_sharing: Optional[bool] = None


class UserMeResponse(BaseModel):
    id: str
    username: str
    display_name: str
    email: Optional[str] = None
    avatar_url: Optional[str] = None
    bio: str = ""
    friends_only_sharing: bool = False
    created_at: str


class PublicProfileResponse(BaseModel):
    id: str
    username: str
    display_name: str
    avatar_url: Optional[str] = None
    bio: str = ""
    relationship: str = "none"  # "self" | "friend" | "pending_sent" | "pending_received" | "none"
    pending_request_id: Optional[str] = None


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: str
    user: UserMeResponse


class UsernameCheckResponse(BaseModel):
    username: str
    available: bool
    reason: Optional[str] = None


class ForgotPasswordResponse(BaseModel):
    message: str
    dev_reset_link: Optional[str] = None
