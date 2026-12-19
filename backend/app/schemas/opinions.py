from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field, field_validator

ALLOWED_NOTE_COLORS = {
    "#B8FFF7",
    "#C4FFF9",
    "#FFF4A3",
    "#FFD6E0",
    "#D9F99D",
    "#E0E7FF",
    "#FFE4B5",
    "#FFFFFF",
}


class OpinionCreate(BaseModel):
    title: str = Field(min_length=1, max_length=140)
    content: str = Field(min_length=1, max_length=5000)
    note_color: str = Field(default="#B8FFF7")

    @field_validator("note_color")
    @classmethod
    def check_color(cls, v: str) -> str:
        c = v.upper()
        return c if c in ALLOWED_NOTE_COLORS else "#B8FFF7"


class OpinionUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=140)
    content: Optional[str] = Field(default=None, min_length=1, max_length=5000)
    note_color: Optional[str] = None

    @field_validator("note_color")
    @classmethod
    def check_color(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        c = v.upper()
        return c if c in ALLOWED_NOTE_COLORS else "#B8FFF7"


class WeeklyThoughtCreate(BaseModel):
    title: str = Field(min_length=1, max_length=140)
    content: str = Field(min_length=1, max_length=5000)
    note_color: str = Field(default="#C4FFF9")
    week_label: Optional[str] = Field(default=None, max_length=40)

    @field_validator("note_color")
    @classmethod
    def check_color(cls, v: str) -> str:
        c = v.upper()
        return c if c in ALLOWED_NOTE_COLORS else "#C4FFF9"


class WeeklyThoughtUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=140)
    content: Optional[str] = Field(default=None, min_length=1, max_length=5000)
    note_color: Optional[str] = None
    week_label: Optional[str] = Field(default=None, max_length=40)

    @field_validator("note_color")
    @classmethod
    def check_color(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        c = v.upper()
        return c if c in ALLOWED_NOTE_COLORS else "#C4FFF9"


class ReactionToggleRequest(BaseModel):
    reaction: str = Field(pattern="^(resonate|insightful|heart)$")
