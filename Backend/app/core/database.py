"""Database access.

SmartClinic runs on SQL Server on a school computer (pyodbc) and on PostgreSQL online, for example
Supabase (psycopg). DB_CONNECTION_STRING decides which one:

    Driver={ODBC Driver 17 for SQL Server};Server=...        -> SQL Server
    postgresql://user:password@host:5432/postgres            -> PostgreSQL

The repositories are written in T-SQL and call `get_connection()`. For PostgreSQL the connection is a thin
wrapper that behaves like a pyodbc connection and turns the few T-SQL words the project uses into their
PostgreSQL form, so one set of repositories serves both databases.
"""

import logging
import re
from functools import lru_cache

from fastapi import HTTPException

from app.core.config import DB_CONNECTION_STRING

try:  # SQL Server driver. Not needed (and not installed) when only PostgreSQL is used.
    import pyodbc
except ImportError:  # pragma: no cover
    pyodbc = None
try:  # PostgreSQL driver. Not needed when only SQL Server is used.
    import psycopg
    import psycopg_pool
except ImportError:  # pragma: no cover
    psycopg = None
    psycopg_pool = None

logger = logging.getLogger(__name__)


def _classes(*names: tuple) -> tuple:
    found = []
    for module, name in names:
        if module is not None and hasattr(module, name):
            found.append(getattr(module, name))
    return tuple(found)


# `except IntegrityError:` and `except DatabaseError:` work for whichever driver is installed.
IntegrityError = _classes((pyodbc, "IntegrityError"), (getattr(psycopg, "errors", None), "IntegrityError"))
DatabaseError = _classes((pyodbc, "Error"), (psycopg, "Error"))


def uses_postgres(connection_string: str | None = None) -> bool:
    value = (DB_CONNECTION_STRING if connection_string is None else connection_string).strip().lower()
    return value.startswith(("postgres://", "postgresql://"))


# ------------------------------------------------------------------ T-SQL -> PostgreSQL

_TOP = re.compile(r"\bSELECT\s+TOP\s*(?:\(\s*(\?|\d+)\s*\)|(\d+))", re.I)
_OUTPUT = re.compile(r"\s+OUTPUT\s+(INSERTED\.\w+(?:\s*,\s*INSERTED\.\w+)*)", re.I)


@lru_cache(maxsize=1024)
def to_postgres(sql: str) -> tuple[str, bool, bool]:
    """Returns (PostgreSQL text, whether the first ? moved to the end because of TOP (?), whether it has parameters)."""
    sql = re.sub(r"\bN'", "'", sql)
    sql = sql.replace("SYSUTCDATETIME()", "(now() AT TIME ZONE 'utc')")
    sql = re.sub(r"\bLEN\(", "LENGTH(", sql, flags=re.I)
    sql = re.sub(r"\bAS\s+NVARCHAR\(", "AS VARCHAR(", sql, flags=re.I)
    suffix = ""
    limit_first = False
    top = _TOP.search(sql)
    if top:
        sql = _TOP.sub("SELECT", sql, count=1)
        size = top.group(1) or top.group(2)
        suffix = " LIMIT ?" if size == "?" else f" LIMIT {size}"
        limit_first = size == "?"
    output = _OUTPUT.search(sql)
    if output:
        columns = ", ".join(part.strip().split(".")[1] for part in output.group(1).split(","))
        sql = sql[: output.start()] + sql[output.end():]
        suffix += f" RETURNING {columns}"
    sql = sql.rstrip().rstrip(";") + suffix
    has_params = "?" in sql
    if has_params:  # a literal % (for example in LIKE) must be doubled when parameters are used
        sql = sql.replace("%", "%%").replace("?", "%s")
    return sql, limit_first, has_params


class _Cursor:
    def __init__(self, cursor):
        self._cursor = cursor

    def execute(self, sql: str, *params):
        text, limit_first, has_params = to_postgres(sql)
        values = list(params[0]) if len(params) == 1 and isinstance(params[0], (list, tuple)) else list(params)
        values = [int(v) if isinstance(v, bool) else v for v in values]  # the tables keep yes/no as 0 or 1
        if limit_first and values:
            values.append(values.pop(0))
        self._cursor.execute(text, values if has_params else None)
        return self

    def fetchone(self):
        return self._cursor.fetchone()

    def fetchall(self):
        return self._cursor.fetchall()

    def fetchmany(self, size: int):
        return self._cursor.fetchmany(size)

    @property
    def rowcount(self) -> int:
        return self._cursor.rowcount


class _Connection:
    """Behaves like a pyodbc connection: `with connection:` commits (or rolls back); close() returns it to the pool."""

    def __init__(self, connection, pool=None):
        self._connection = connection
        self._pool = pool

    def cursor(self) -> _Cursor:
        return _Cursor(self._connection.cursor())

    def commit(self) -> None:
        self._connection.commit()

    def rollback(self) -> None:
        self._connection.rollback()

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, traceback) -> None:
        if exc_type is None:
            self._connection.commit()
        else:
            self._connection.rollback()

    def close(self) -> None:
        if self._pool is not None:
            self._connection.rollback()  # a finished read leaves a transaction open; end it quietly
            self._pool.putconn(self._connection)
        else:
            self._connection.close()


_pool = None


def _postgres_pool():
    """A few connections are kept open: a new secure connection for every request would be slow online."""
    global _pool
    if _pool is None:
        _pool = psycopg_pool.ConnectionPool(
            DB_CONNECTION_STRING, min_size=1, max_size=5, open=False, timeout=8,
            kwargs={"cursor_factory": psycopg.ClientCursor, "connect_timeout": 5},
            check=psycopg_pool.ConnectionPool.check_connection,  # drops connections the server closed while idle
        )
        _pool.open()
    return _pool


def connect_postgres(connection_string: str) -> _Connection:
    """A single, non-pooled connection (used by the tests and by one-off scripts)."""
    return _Connection(psycopg.connect(
        connection_string, cursor_factory=psycopg.ClientCursor, connect_timeout=5, client_encoding="UTF8"))


def get_connection():
    if not DB_CONNECTION_STRING:
        raise HTTPException(
            status_code=503,
            detail="The database is not configured. Set DB_CONNECTION_STRING in Backend/.env.",
        )

    if uses_postgres():
        if psycopg is None:
            raise HTTPException(status_code=503, detail="The PostgreSQL driver is not installed (pip install -r requirements.txt).")
        try:
            pool = _postgres_pool()
            return _Connection(pool.getconn(), pool)
        except Exception as error:  # noqa: BLE001 - pool timeout, wrong password, network
            logger.error("PostgreSQL connection failed: %s", error.__class__.__name__)
            raise HTTPException(
                status_code=503,
                detail="Could not connect to the database. Check the connection settings and server status.",
            ) from error

    if pyodbc is None:
        raise HTTPException(status_code=503, detail="The SQL Server driver is not installed (pip install pyodbc).")
    try:
        return pyodbc.connect(DB_CONNECTION_STRING, timeout=5)
    except pyodbc.Error as error:
        logger.error("SQL Server connection failed: %s", error.__class__.__name__)
        raise HTTPException(
            status_code=503,
            detail="Could not connect to SQL Server. Check the connection settings and server status.",
        ) from error
