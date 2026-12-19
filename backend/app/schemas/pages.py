from __future__ import annotations

from datetime import date
from typing import List, Optional

from pydantic import BaseModel, Field, field_validator

ALLOWED_PAPER_COLORS = {
    "#3FA2FF",
    "#227DFF",
    "#5CB4FF",
    "#7CC4FA",
    "#FFF9E6",
    "#E0F2FE",
}


class PageCreate(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    description: str = Field(default="", max_length=4000)
    memory_date: Optional[date] = None
    tags: List[str] = Field(default_factory=list, max_length=12)
    paper_color: str = Field(default="#3FA2FF")

    @field_validator("tags")
    @classmethod
    def clean_tags(cls, tags: List[str]) -> List[str]:
        cleaned = []
        seen = set()
        for t in tags:
            s = t.strip().lstrip("#").lower()[:30]
            if s and s not in seen:
                seen.add(s)
                cleaned.append(s)
        return cleaned[:12]

    @field_validator("paper_color")
    @classmethod
    def check_paper_color(cls, v: str) -> str:
        c = v.upper()
        return c if c in ALLOWED_PAPER_COLORS else "#3FA2FF"


class PageUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=180)
    description: Optional[str] = Field(default=None, max_length=4000)
    memory_date: Optional[date] = None
    tags: Optional[List[str]] = Field(default=None, max_length=12)
    paper_color: Optional[str] = None
    visibility: Optional[str] = Field(default=None, pattern="^(private|shared|public)$")

    @field_validator("tags")
    @classmethod
    def clean_tags(cls, tags: Optional[List[str]]) -> Optional[List[str]]:
        if tags is None:
            return None
        cleaned = []
        seen = set()
        for t in tags:
            s = t.strip().lstrip("#").lower()[:30]
            if s and s not in seen:
                seen.add(s)
                cleaned.append(s)
        return cleaned[:12]

    @field_validator("paper_color")
    @classmethod
    def check_paper_color(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        c = v.upper()
        return c if c in ALLOWED_PAPER_COLORS else "#3FA2FF"


class PageImageUpdate(BaseModel):
    caption: str = Field(default="", max_length=500)


class PageImageReorderRequest(BaseModel):
    image_ids: List[str] = Field(min_length=1)
