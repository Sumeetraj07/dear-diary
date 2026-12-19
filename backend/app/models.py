from __future__ import annotations

import uuid
from datetime import date, datetime, timezone
from typing import Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    column,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    return str(uuid.uuid4())


class Profile(Base):
    __tablename__ = "profiles"
    __table_args__ = (
        Index("idx_profiles_username_lower", func.lower(column("username")), unique=True),
        Index("idx_profiles_email_lower", func.lower(column("email")), unique=True),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    username: Mapped[str] = mapped_column(String(24), nullable=False, unique=True)
    display_name: Mapped[str] = mapped_column(String(80), nullable=False)
    email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, unique=True)
    avatar_path: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    bio: Mapped[str] = mapped_column(String(500), nullable=False, default="")
    friends_only_sharing: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    local_credential: Mapped[Optional["LocalCredential"]] = relationship(
        back_populates="profile", uselist=False, cascade="all, delete-orphan"
    )


class LocalCredential(Base):
    """Stores password hashes exclusively for local authentication mode.
    Never exposed by any API serializer; unused when AUTH_BACKEND=supabase.
    """

    __tablename__ = "local_credentials"

    profile_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("profiles.id", ondelete="CASCADE"), primary_key=True
    )
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    profile: Mapped[Profile] = relationship(back_populates="local_credential")


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    profile_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class FriendRequest(Base):
    __tablename__ = "friend_requests"
    __table_args__ = (
        CheckConstraint("sender_id <> receiver_id", name="ck_friend_requests_no_self"),
        CheckConstraint(
            "status IN ('pending', 'accepted', 'rejected', 'cancelled')",
            name="ck_friend_requests_status",
        ),
        Index("idx_friend_requests_receiver_status", "receiver_id", "status"),
        Index("idx_friend_requests_sender_status", "sender_id", "status"),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    sender_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    receiver_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    responded_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class Friendship(Base):
    __tablename__ = "friendships"
    __table_args__ = (
        CheckConstraint("user_id <> friend_id", name="ck_friendships_no_self"),
        UniqueConstraint("user_id", "friend_id", name="uq_friendships_pair"),
        Index("idx_friendships_user_id", "user_id"),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    friend_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class Opinion(Base):
    __tablename__ = "opinions"
    __table_args__ = (
        CheckConstraint("status IN ('draft', 'published')", name="ck_opinions_status"),
        CheckConstraint("visibility IN ('private', 'shared', 'public')", name="ck_opinions_visibility"),
        Index("idx_opinions_author_created", "author_id", "created_at"),
        Index("idx_opinions_status_published", "status", "published_at"),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    author_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(140), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    note_color: Mapped[str] = mapped_column(String(16), nullable=False, default="#B8FFF7")
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="draft")
    visibility: Mapped[str] = mapped_column(String(16), nullable=False, default="private")
    published_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )


class WeeklyThought(Base):
    __tablename__ = "weekly_thoughts"
    __table_args__ = (
        CheckConstraint("status IN ('draft', 'published')", name="ck_weekly_thoughts_status"),
        CheckConstraint(
            "visibility IN ('private', 'shared', 'public')", name="ck_weekly_thoughts_visibility"
        ),
        Index("idx_weekly_thoughts_author_created", "author_id", "created_at"),
        Index("idx_weekly_thoughts_status_published", "status", "published_at"),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    author_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(140), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    note_color: Mapped[str] = mapped_column(String(16), nullable=False, default="#C4FFF9")
    week_label: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="draft")
    visibility: Mapped[str] = mapped_column(String(16), nullable=False, default="private")
    published_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )


class ContentReaction(Base):
    __tablename__ = "content_reactions"
    __table_args__ = (
        CheckConstraint("content_type IN ('opinion', 'weekly_thought')", name="ck_reactions_type"),
        CheckConstraint("reaction IN ('resonate', 'insightful', 'heart')", name="ck_reactions_value"),
        UniqueConstraint("user_id", "content_type", "content_id", "reaction", name="uq_reaction_user"),
        Index("idx_reactions_target", "content_type", "content_id"),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    content_type: Mapped[str] = mapped_column(String(24), nullable=False)
    content_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), nullable=False)
    reaction: Mapped[str] = mapped_column(String(24), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class Story(Base):
    __tablename__ = "stories"
    __table_args__ = (
        CheckConstraint("status IN ('draft', 'published')", name="ck_stories_status"),
        CheckConstraint("visibility IN ('private', 'shared', 'public')", name="ck_stories_visibility"),
        Index("idx_stories_author_updated", "author_id", "updated_at"),
        Index("idx_stories_public", "status", "visibility", "published_at"),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    author_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    cover_image: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="draft")
    visibility: Mapped[str] = mapped_column(String(16), nullable=False, default="private")
    published_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    chapters: Mapped[list["Chapter"]] = relationship(
        back_populates="story",
        cascade="all, delete-orphan",
        order_by="Chapter.chapter_order.asc(), Chapter.created_at.asc()",
    )


class Chapter(Base):
    __tablename__ = "chapters"
    __table_args__ = (
        CheckConstraint("chapter_order >= 0", name="ck_chapters_order_nonneg"),
        Index("idx_chapters_story_order", "story_id", "chapter_order"),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    story_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("stories.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False, default="")
    chapter_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    story: Mapped[Story] = relationship(back_populates="chapters")


class MemoryPage(Base):
    __tablename__ = "memory_pages"
    __table_args__ = (
        CheckConstraint("status IN ('draft', 'published')", name="ck_pages_status"),
        CheckConstraint("visibility IN ('private', 'shared', 'public')", name="ck_pages_visibility"),
        Index("idx_pages_author_updated", "author_id", "updated_at"),
        Index("idx_pages_public", "status", "visibility", "published_at"),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    author_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    memory_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    tags: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    paper_color: Mapped[str] = mapped_column(String(16), nullable=False, default="#3FA2FF")
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="draft")
    visibility: Mapped[str] = mapped_column(String(16), nullable=False, default="private")
    published_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    images: Mapped[list["PageImage"]] = relationship(
        back_populates="page",
        cascade="all, delete-orphan",
        order_by="PageImage.image_order.asc(), PageImage.created_at.asc()",
    )


class PageImage(Base):
    __tablename__ = "page_images"
    __table_args__ = (
        CheckConstraint("file_size > 0", name="ck_page_images_size_pos"),
        CheckConstraint("image_order >= 0", name="ck_page_images_order_nonneg"),
        Index("idx_page_images_page_order", "page_id", "image_order"),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    page_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("memory_pages.id", ondelete="CASCADE"), nullable=False
    )
    storage_path: Mapped[str] = mapped_column(String(512), nullable=False, unique=True)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    mime_type: Mapped[str] = mapped_column(String(64), nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)
    caption: Mapped[str] = mapped_column(String(500), nullable=False, default="")
    image_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    page: Mapped[MemoryPage] = relationship(back_populates="images")


class ContentShare(Base):
    __tablename__ = "content_shares"
    __table_args__ = (
        CheckConstraint("owner_id <> recipient_id", name="ck_shares_no_self"),
        CheckConstraint(
            "content_type IN ('story', 'page', 'opinion', 'weekly_thought')",
            name="ck_shares_content_type",
        ),
        Index("idx_shares_recipient_active", "recipient_id", "revoked_at"),
        Index("idx_shares_owner_content", "owner_id", "content_type", "content_id"),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    owner_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    recipient_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    content_type: Mapped[str] = mapped_column(String(24), nullable=False)
    content_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class Notification(Base):
    __tablename__ = "notifications"
    __table_args__ = (
        CheckConstraint(
            "notification_type IN ("
            "'friend_request','friend_accepted','story_shared','page_shared',"
            "'opinion_shared','weekly_thought_shared','invite_accepted'"
            ")",
            name="ck_notifications_type",
        ),
        Index("idx_notifications_recipient_created", "recipient_id", "created_at"),
        Index("idx_notifications_recipient_unread", "recipient_id", "is_read"),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    recipient_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    sender_id: Mapped[Optional[str]] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True
    )
    notification_type: Mapped[str] = mapped_column(String(32), nullable=False)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    message: Mapped[str] = mapped_column(String(500), nullable=False, default="")
    related_content_type: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    related_content_id: Mapped[Optional[str]] = mapped_column(Uuid(as_uuid=False), nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class InviteLink(Base):
    __tablename__ = "invite_links"

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    token: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    inviter_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    note: Mapped[str] = mapped_column(String(280), nullable=False, default="")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_by: Mapped[Optional[str]] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True
    )
    used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
