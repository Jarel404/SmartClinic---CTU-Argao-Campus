from contextlib import closing

from fastapi import APIRouter, HTTPException

from app.core.database import DatabaseError, get_connection

router = APIRouter(tags=["Health"])


@router.get("/health")
def health() -> dict:
    """Open before a demo: confirms the backend can reach the database."""
    try:
        with closing(get_connection()) as connection:
            connection.cursor().execute("SELECT 1").fetchone()
    except DatabaseError as error:
        raise HTTPException(status_code=503, detail="The database answered with an error.") from error
    return {"status": "ok", "database": "connected"}
