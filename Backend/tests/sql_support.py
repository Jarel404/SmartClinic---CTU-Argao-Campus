"""Run the real repository SQL against SQLite, so tests exercise the queries.

The production database is SQL Server. This file turns the T-SQL that the
repositories send (and the table definitions in database/schema.sql) into SQLite
so the same code can run in a test on any computer. It only knows the small
subset of T-SQL that the project uses. It needs the `sqlglot` package, and the
tests that use it are skipped when it is not installed.
"""

import re
import sqlite3
from datetime import date, datetime, time
from decimal import Decimal
from pathlib import Path

try:  # the app recognises this error class whichever database driver is installed
    from psycopg.errors import IntegrityError as DriverIntegrityError
except ImportError:  # pragma: no cover - only a SQL Server-only computer
    from pyodbc import IntegrityError as DriverIntegrityError

SCHEMA = Path(__file__).resolve().parents[1] / "database" / "schema.sql"

DEFAULT_HOURS = [
    ("Weekdays", day, "08:00", "17:00") for day in (1, 2, 3, 4, 5)
] + [
    ("Weekday evenings", day, "18:00", "21:00") for day in (1, 2, 3, 4, 5)
] + [
    ("Saturday morning", 6, "08:00", "12:00"),
    ("Saturday afternoon", 6, "13:00", "17:00"),
]

sqlite3.register_adapter(Decimal, float)
sqlite3.register_adapter(datetime, lambda value: value.isoformat(sep=" "))
sqlite3.register_adapter(date, lambda value: value.isoformat())
sqlite3.register_adapter(time, lambda value: value.strftime("%H:%M:%S"))
sqlite3.register_converter("TIMESTAMP", lambda raw: datetime.fromisoformat(raw.decode()))
sqlite3.register_converter("DATETIME", lambda raw: datetime.fromisoformat(raw.decode()))
sqlite3.register_converter("DATE", lambda raw: date.fromisoformat(raw.decode()[:10]))
sqlite3.register_converter("TIME", lambda raw: time.fromisoformat(raw.decode()))
sqlite3.register_converter("DECIMAL", lambda raw: Decimal(raw.decode()))


def _translate(sql: str) -> tuple[str, int | None]:
    """T-SQL -> SQLite. Returns the new SQL and the position of a TOP (?) parameter."""
    import sqlglot

    sql = sql.replace("dbo.", "")
    sql = re.sub(r"\bN'", "'", sql)
    sql = sql.replace("SYSUTCDATETIME()", "CURRENT_TIMESTAMP")

    limit_first = False
    if re.search(r"SELECT\s+TOP\s*\(\?\)", sql, re.I):
        sql = re.sub(r"SELECT\s+TOP\s*\(\?\)", "SELECT", sql, flags=re.I)
        sql += " LIMIT ?"
        limit_first = True

    returning = ""
    match = re.search(r"\s+OUTPUT\s+(INSERTED\.\w+(?:\s*,\s*INSERTED\.\w+)*)", sql, re.I)
    if match:
        columns = [c.strip().split(".")[1] for c in match.group(1).split(",")]
        sql = sql[: match.start()] + sql[match.end():]
        returning = " RETURNING " + ", ".join(columns)

    sql = sqlglot.transpile(sql, read="tsql", write="sqlite")[0] + returning
    return sql, 0 if limit_first else None


class _Cursor:
    def __init__(self, connection: sqlite3.Connection):
        self._cursor = connection.cursor()

    def execute(self, sql: str, *params):
        sql, limit_first = _translate(sql)
        params = list(params)
        if limit_first is not None:
            params.append(params.pop(0))
        try:
            self._cursor.execute(sql, params)
        except sqlite3.IntegrityError as error:
            raise DriverIntegrityError(str(error)) from error
        return self

    def fetchone(self):
        return self._cursor.fetchone()

    def fetchall(self):
        return self._cursor.fetchall()

    def fetchmany(self, size):
        return self._cursor.fetchmany(size)

    @property
    def rowcount(self):
        return self._cursor.rowcount


class Connection:
    """Behaves like a database connection: `with connection:` commits or rolls back."""

    def __init__(self, database: sqlite3.Connection):
        self._database = database

    def cursor(self):
        return _Cursor(self._database)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, traceback):
        if exc_type is None:
            self._database.commit()
        else:
            self._database.rollback()

    def close(self):
        # The test database is shared between calls, so it stays open.
        pass


def create_database() -> sqlite3.Connection:
    import sqlglot

    database = sqlite3.connect(
        ":memory:", detect_types=sqlite3.PARSE_DECLTYPES, check_same_thread=False
    )
    database.execute("PRAGMA foreign_keys = ON")
    script = SCHEMA.read_text(encoding="utf-8")
    for block in re.findall(r"CREATE TABLE dbo\.\w+ \(.*?\n    \);", script, re.S):
        block = block.replace("dbo.", "").replace("NVARCHAR(MAX)", "NVARCHAR(4000)").replace("VARBINARY(MAX)", "BLOB")
        block = re.sub(r"\bN'", "'", block)
        block = block.replace(
            "DEFAULT (CONVERT(date, DATEADD(HOUR, 8, SYSUTCDATETIME())))", "DEFAULT (CURRENT_DATE)"
        )
        block = block.replace("SYSUTCDATETIME()", "CURRENT_TIMESTAMP")
        database.execute(sqlglot.transpile(block, read="tsql", write="sqlite")[0])
    # Part 9 of the script adds the "hidden" columns with ALTER TABLE.
    part9 = script.split("Part 9:", 1)[1]
    for table, column, kind, extra in re.findall(
        r"ALTER TABLE dbo\.(\w+)\s+ADD (\w+) (\w+(?:\(\d+\))?)([^;]*);", part9, re.S
    ):
        default = " NOT NULL DEFAULT 0" if "NOT NULL" in extra else ""
        database.execute(f"ALTER TABLE {table} ADD COLUMN {column} { {'BIT': 'INTEGER', 'NVARCHAR': 'TEXT'}.get(kind.split('(')[0], 'TIMESTAMP') }{default}")
    for label, day, opens, closes in DEFAULT_HOURS:
        database.execute(
            "INSERT INTO clinic_hours (label, day_of_week, open_time, close_time) VALUES (?, ?, ?, ?)",
            (label, day, opens + ":00", closes + ":00"),
        )
    database.commit()
    return database


# ------------------------------------------------------------------ real PostgreSQL (optional)
#
# Set TEST_POSTGRES_DSN to run the repository tests against a real, empty PostgreSQL database, for example
#   TEST_POSTGRES_DSN="postgresql://postgres@localhost:5432/smartclinic_test" python -m pytest tests
# The tests then use database/schema_postgres.sql and the same wrapper the website uses online.

SCHEMA_POSTGRES = Path(__file__).resolve().parents[1] / "database" / "schema_postgres.sql"


class PostgresTestDb:
    """Just enough of a connection for the tests that look straight into the tables."""

    def __init__(self, dsn: str):
        import psycopg

        self.dsn = dsn
        self._connection = psycopg.connect(dsn, autocommit=True, cursor_factory=psycopg.ClientCursor)
        self._connection.execute("DROP SCHEMA IF EXISTS dbo CASCADE")
        self._connection.execute(SCHEMA_POSTGRES.read_text(encoding="utf-8"))
        self._connection.execute("SET search_path TO dbo, public")

    def execute(self, sql: str, params=()):
        return self._connection.execute(sql.replace("?", "%s"), list(params) or None)

    def commit(self):
        pass  # autocommit
