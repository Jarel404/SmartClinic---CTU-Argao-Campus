from fastapi import APIRouter, Body, Depends, HTTPException, Path, Query

from app.api.auth import require_staff
from app.models.admin import ActiveChange, DutyChange, StaffCreate
from app.services import audit_service, staff_service

router = APIRouter(tags=["Admin"])


def admin_only(user: dict = Depends(require_staff)) -> dict:
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Only the administrator can do this.")
    return user


@router.get("/admin/audit")
def audit_log(
    category: str = Query("", max_length=30), role: str = Query("", max_length=20), q: str = Query("", max_length=80),
    start: str = Query("", alias="from", max_length=10), end: str = Query("", alias="to", max_length=10),
    before: int | None = Query(None, ge=1), _admin: dict = Depends(admin_only),
) -> dict:
    """Who did what and when, newest first. Admin only; it holds no medical details."""
    return audit_service.search(category, role, q, start, end, before)


@router.get("/admin/staff")
def list_staff(_admin: dict = Depends(admin_only)) -> dict:
    return {"staff": staff_service.list_staff()}


@router.post("/admin/staff", status_code=201)
def create_staff(request: StaffCreate = Body(...), _admin: dict = Depends(admin_only)) -> dict:
    return staff_service.create_staff(request)


@router.patch("/admin/staff/{account_id}/duty")
def change_duty(
    account_id: int = Path(..., ge=1),
    request: DutyChange = Body(...),
    _admin: dict = Depends(admin_only),
) -> dict:
    return staff_service.set_duty(account_id, request.duty)


@router.patch("/admin/staff/{account_id}/active")
def change_active(
    account_id: int = Path(..., ge=1),
    request: ActiveChange = Body(...),
    _admin: dict = Depends(admin_only),
) -> dict:
    return staff_service.set_active(account_id, request.active)
