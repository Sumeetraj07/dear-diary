from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, Field


class StoryCreate(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    description: str = Field(default="", max_length=2000)


class StoryUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=180)
    description: Optional[str] = Field(default=None, max_length=2000)
    visibility: Optional[str] = Field(default=None, pattern="^(private|shared|public)$")


class StoryPublishRequest(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    description: Optional[str] = Field(default=None, max_length=2000)
    visibility: str = Field(default="public", pattern="^(private|shared|public)$")


class ChapterCreate(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    content: str = Field(default="", max_length=100000)
    chapter_order: Optional[int] = Field(default=None, ge=0)


class ChapterUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=180)
    content: Optional[str] = Field(default=None, max_length=100000)


class ChapterReorderRequest(BaseModel):
    chapter_ids: List[str] = Field(min_length=1)
