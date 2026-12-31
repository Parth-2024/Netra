"""A small per-visitor limit, so a shared link can't run up the Gemini bill unnoticed."""

import time
from collections import deque
from collections.abc import Callable


class RateLimiter:
    def __init__(self, per_minute: int, clock: Callable[[], float] = time.monotonic):
        self._per_minute = per_minute
        self._clock = clock
        self._hits: dict[str, deque[float]] = {}

    def allow(self, visitor: str) -> bool:
        now = self._clock()
        for key in [k for k, hits in self._hits.items() if hits[-1] <= now - 60]:
            del self._hits[key]
        hits = self._hits.get(visitor, deque())
        while hits and hits[0] <= now - 60:
            hits.popleft()
        if len(hits) >= self._per_minute:
            return False
        hits.append(now)
        self._hits[visitor] = hits
        return True
