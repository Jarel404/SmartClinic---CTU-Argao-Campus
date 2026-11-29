import logging

import pyodbc
from fastapi import HTTPException

from app.core.config import DB_CONNECTION_STRING

logger = logging.getLogger(__name__)


def get_connection() -> pyodbc.Connection:
    if not DB_CONNECTION_STRING:
        raise HTTPException(
            status_code=503,
            detail="SQL Server is not configured. Set DB_CONNECTION_STRING in Backend/.env.",
        )

    try:
        return pyodbc.connect(DB_CONNECTION_STRING, timeout=5)
    except pyodbc.Error as error:
        logger.error("SQL Server connection failed: %s", error.__class__.__name__)
        raise HTTPException(
            status_code=503,
            detail="Could not connect to SQL Server. Check the connection settings and server status.",
        ) from error
