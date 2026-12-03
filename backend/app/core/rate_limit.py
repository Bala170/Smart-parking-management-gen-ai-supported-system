"""Small in-process sliding-window rate limiter (no external dependency).

Suitable for a single API process. For multiple workers, back it with Redis.
"""
import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

_hits: dict[str, deque] = defaultdict(deque)
_lock = threading.Lock()


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def rate_limit(name: str, max_requests: int, window_seconds: int):
    def dependency(request: Request):
        key = f"{name}:{_client_ip(request)}"
        now = time.monotonic()
        with _lock:
            bucket = _hits[key]
            while bucket and now - bucket[0] > window_seconds:
                bucket.popleft()
            if len(bucket) >= max_requests:
                retry = int(window_seconds - (now - bucket[0])) + 1
                raise HTTPException(429, f"Too many requests. Try again in {retry}s.",
                                    headers={"Retry-After": str(retry)})
            bucket.append(now)

    return dependency


def reset_all() -> None:
    with _lock:
        _hits.clear()
