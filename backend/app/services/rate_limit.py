from collections import deque
from math import ceil
from threading import Lock
from time import monotonic


class SlidingWindowRateLimiter:
    def __init__(self, limit: int, window_ms: int):
        if limit < 1 or window_ms < 1:
            raise ValueError("Rate limit and window must be positive.")
        self.limit = limit
        self.window_seconds = window_ms / 1000
        self._requests: dict[str, deque[float]] = {}
        self._lock = Lock()

    def consume(self, key: str) -> int | None:
        now = monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._requests.setdefault(key, deque())
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self.limit:
                return max(1, ceil(self.window_seconds - (now - bucket[0])))
            bucket.append(now)

            if len(self._requests) > 10_000:
                stale = [
                    request_key
                    for request_key, requests in self._requests.items()
                    if not requests or requests[-1] <= cutoff
                ]
                for request_key in stale:
                    self._requests.pop(request_key, None)
        return None
