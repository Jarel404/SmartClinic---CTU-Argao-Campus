from fastapi import APIRouter, Body, Depends, HTTPException, Path

from app.api.auth import require_staff
from app.models.announcements import AnnouncementIn
from app.services import announcement_service

router = APIRouter(tags=["Announcements"])


def _secretary(user: dict = Depends(require_staff)) -> dict:
    if user["role"] != "secretary":
        raise HTTPException(status_code=403, detail="Only the secretary can post announcements.")
    return user


@router.get("/announcements")
def announcements() -> dict:
    """Public: the home page and the patient dashboard show the current announcements."""
    return announcement_service.list_current()


@router.get("/announcements/manage")
def manage(user: dict = Depends(_secretary)) -> dict:
    return announcement_service.list_for_staff()


@router.post("/announcements", status_code=201)
def post(request: AnnouncementIn = Body(...), user: dict = Depends(_secretary)) -> dict:
    return announcement_service.create(user, request)


@router.put("/announcements/{announcement_id}")
def edit(
    announcement_id: int = Path(..., ge=1), request: AnnouncementIn = Body(...), user: dict = Depends(_secretary)
) -> dict:
    return announcement_service.update(user, announcement_id, request)


@router.delete("/announcements/{announcement_id}")
def remove(announcement_id: int = Path(..., ge=1), user: dict = Depends(_secretary)) -> dict:
    return announcement_service.remove(user, announcement_id)
