"""In-memory sliding-window throttles for the auth endpoints.

State lives in the process, which is enough for a single Render instance.
Running several instances would need a shared store such as Redis.
"""

import threading
import time
from collections import defaultdict, deque


class SlidingWindowLimiter:
    def __init__(self, limit: int, window_seconds: int):
        self.limit = limit
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def _prune(self, key: str, now: float) -> deque[float]:
        hits = self._hits[key]
        while hits and hits[0] <= now - self.window_seconds:
            hits.popleft()
        if not hits:
            self._hits.pop(key, None)
            hits = self._hits[key]
        return hits

    def is_blocked(self, key: str) -> bool:
        with self._lock:
            return len(self._prune(key, time.monotonic())) >= self.limit

    def hit(self, key: str) -> bool:
        """Record one attempt. Returns False when the key is already over the limit."""
        with self._lock:
            now = time.monotonic()
            hits = self._prune(key, now)
            if len(hits) >= self.limit:
                return False
            hits.append(now)
            return True

    def clear(self, key: str) -> None:
        with self._lock:
            self._hits.pop(key, None)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


auth_ip_limiter = SlidingWindowLimiter(limit=30, window_seconds=10 * 60)
failed_login_limiter = SlidingWindowLimiter(limit=5, window_seconds=15 * 60)


def reset_all() -> None:
    auth_ip_limiter.reset()
    failed_login_limiter.reset()
