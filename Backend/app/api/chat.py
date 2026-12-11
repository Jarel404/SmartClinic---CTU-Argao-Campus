from typing import Literal

from fastapi import APIRouter, Body, Request
from pydantic import BaseModel, Field

from app.core import rate_limit
from app.services import chat_service

router = APIRouter(tags=["Assistant"])


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(..., max_length=1000)


class ChatRequest(BaseModel):
    messages: list[ChatTurn] = Field(..., min_length=1, max_length=20)


@router.post("/chat")
def chat(http: Request, request: ChatRequest = Body(...)) -> dict:
    """Public clinic assistant. It only knows public clinic facts and never sees patient data."""
    rate_limit.hit(f"chat:{rate_limit.client_address(http)}", 12, 60,
                   "You are sending messages too quickly. Please wait a minute.")
    rate_limit.hit("chat:all", 60, 60, "The assistant is busy. Please try again in a minute.")  # protects the free quota
    return chat_service.reply([turn.model_dump() for turn in request.messages])
