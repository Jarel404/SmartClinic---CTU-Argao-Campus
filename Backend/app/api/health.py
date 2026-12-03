from contextlib import closing

import pyodbc
from fastapi import APIRouter, HTTPException

from app.core.database import get_connection

router = APIRouter()


@router.get("/health")
def health() -> dict:
    """Open before a demo: confirms the backend can reach SQL Server."""
    try:
        with closing(get_connection()) as connection:
            connection.cursor().execute("SELECT 1").fetchone()
    except pyodbc.Error as error:
        raise HTTPException(status_code=503, detail="SQL Server answered with an error.") from error
    return {"status": "ok", "database": "connected"}
