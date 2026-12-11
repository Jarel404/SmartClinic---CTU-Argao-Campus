from fastapi import APIRouter, Path, Request

from app.core import rate_limit
from app.services import verify_service

router = APIRouter(tags=["Verification"])


@router.get("/verify/{code}")
def verify(request: Request, code: str = Path(..., max_length=40)) -> dict:
    """Public: anyone who scans the QR code on a document can check it is genuine."""
    rate_limit.hit(
        f"verify:{rate_limit.client_address(request)}", 40, 60,
        "Too many checks from this connection. Please wait a minute and try again.",
    )
    return verify_service.verify(code)
