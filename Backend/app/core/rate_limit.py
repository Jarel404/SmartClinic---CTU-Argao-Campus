"""A small in-memory rate limit for routes that have no account to count against.

Registration has no ID number to lock, so it is limited per client address instead.
The counters live in this process only: they reset when the backend restarts, and
each worker process counts on its own. That is enough to slow down a script that
creates accounts in bulk.
"""

import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

from app.core import config

_lock = threading.Lock()
_hits: dict[str, deque] = defaultdict(deque)


def client_address(request: Request) -> str:
    if config.TRUST_PROXY:
        forwarded = request.headers.get("x-forwarded-for", "")
        if forwarded.strip():
            return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def hit(key: str, limit: int, window_seconds: int, message: str) -> None:
    """Count one request for this key and raise 429 once the limit is passed."""
    now = time.monotonic()
    with _lock:
        recent = _hits[key]
        while recent and now - recent[0] > window_seconds:
            recent.popleft()
        if len(recent) >= limit:
            wait = max(1, int(window_seconds - (now - recent[0])))
            raise HTTPException(
                status_code=429, detail=message, headers={"Retry-After": str(wait)}
            )
        recent.append(now)


def reset() -> None:
    """Forget every counter (used by the tests)."""
    with _lock:
        _hits.clear()
