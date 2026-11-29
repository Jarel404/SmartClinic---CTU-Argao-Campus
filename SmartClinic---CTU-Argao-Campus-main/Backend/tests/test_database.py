import pytest
from fastapi import HTTPException

from app.core import database


def test_missing_connection_string_returns_setup_error(monkeypatch):
    monkeypatch.setattr(database, "DB_CONNECTION_STRING", "")

    with pytest.raises(HTTPException) as error:
        database.get_connection()

    assert error.value.status_code == 503
    assert "DB_CONNECTION_STRING" in error.value.detail
