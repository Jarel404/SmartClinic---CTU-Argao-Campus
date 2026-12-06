from pydantic import BaseModel, Field


class AnnouncementIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=100)
    message: str = Field(..., min_length=1, max_length=600)
    showUntil: str = Field(default="", max_length=10)  # YYYY-MM-DD, or empty to keep it up until removed
