from fastapi import APIRouter, Body, Depends, HTTPException, Path, Response

from app.api.auth import AuthenticatedSession, require_session
from app.models.documents import DeclineIn, DocumentRequestIn, IssueIn
from app.services import document_service

router = APIRouter(tags=["Documents"])


def _patient(session: AuthenticatedSession = Depends(require_session)) -> dict:
    if session.user["role"] != "user":
        raise HTTPException(status_code=403, detail="Only patients can request documents.")
    return session.user


def _answerer(session: AuthenticatedSession = Depends(require_session)) -> dict:
    if session.user["role"] not in ("nurse", "doctor"):
        raise HTTPException(status_code=403, detail="Only the nurse or doctor can answer document requests.")
    return session.user


def _releaser(session: AuthenticatedSession = Depends(require_session)) -> dict:
    if session.user["role"] not in ("secretary", "nurse", "doctor"):
        raise HTTPException(status_code=403, detail="Staff access is required.")
    return session.user


@router.get("/me/document-requests")
def my_requests(user: dict = Depends(_patient)) -> dict:
    return document_service.list_mine(user)


@router.post("/me/document-requests", status_code=201)
def request_document(request: DocumentRequestIn = Body(...), user: dict = Depends(_patient)) -> dict:
    return document_service.create_request(user, request)


@router.post("/me/document-requests/{request_id}/cancel")
def cancel_request(request_id: int = Path(..., ge=1), user: dict = Depends(_patient)) -> dict:
    return document_service.cancel_mine(user, request_id)


@router.delete("/me/document-requests/{request_id}")
def delete_my_request(request_id: int = Path(..., ge=1), user: dict = Depends(_patient)) -> dict:
    return document_service.delete_mine(user, request_id)


@router.delete("/document-requests/{request_id}")
def delete_request(request_id: int = Path(..., ge=1), user: dict = Depends(_answerer)) -> dict:
    return document_service.delete_for_staff(user, request_id)


@router.get("/document-requests")
def staff_requests(user: dict = Depends(_answerer)) -> dict:
    return document_service.list_for_staff(user)


@router.get("/document-requests/issued")
def issued_documents(user: dict = Depends(_releaser)) -> dict:
    return document_service.list_issued(user)


@router.post("/document-requests/{request_id}/issue")
def issue_document(request_id: int = Path(..., ge=1), body: IssueIn = Body(...), user: dict = Depends(_answerer)) -> dict:
    return document_service.issue(user, request_id, body)


@router.post("/document-requests/{request_id}/decline")
def decline_request(request_id: int = Path(..., ge=1), body: DeclineIn = Body(...), user: dict = Depends(_answerer)) -> dict:
    return document_service.decline(user, request_id, body)


def _pdf(name: str, data: bytes) -> Response:
    return Response(
        content=data, media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{name}"', "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store"},
    )


@router.get("/me/document-requests/{request_id}/file")
def my_file(request_id: int = Path(..., ge=1), user: dict = Depends(_patient)) -> Response:
    return _pdf(*document_service.download_mine(user, request_id))


@router.get("/document-requests/{request_id}/file")
def staff_file(request_id: int = Path(..., ge=1), user: dict = Depends(_releaser)) -> Response:
    return _pdf(*document_service.download_staff(user, request_id))
