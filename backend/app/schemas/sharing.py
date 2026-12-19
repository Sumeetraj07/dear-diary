from __future__ import annotations

from pydantic import BaseModel, Field


class ShareCreateRequest(BaseModel):
    content_type: str = Field(pattern="^(story|page|opinion|weekly_thought)$")
    content_id: str = Field(min_length=8, max_length=64)
    recipient_username: str = Field(min_length=3, max_length=30)
