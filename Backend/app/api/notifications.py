from fastapi import APIRouter, Depends, Path

from app.api.auth import AuthenticatedSession, require_session
from app.services import notification_service

router = APIRouter(tags=["Notifications"])


@router.get("/notifications")
def mine(session: AuthenticatedSession = Depends(require_session)) -> dict:
    return notification_service.list_mine(session.user)


@router.post("/notifications/read-all")
def read_all(session: AuthenticatedSession = Depends(require_session)) -> dict:
    return notification_service.mark_all_read(session.user)


@router.post("/notifications/{notification_id}/read")
def read_one(notification_id: int = Path(..., ge=1), session: AuthenticatedSession = Depends(require_session)) -> dict:
    return notification_service.mark_read(session.user, notification_id)
