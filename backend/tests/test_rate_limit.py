from app.services.rate_limit import SlidingWindowRateLimiter


def test_sliding_window_limiter_enforces_each_client_budget():
    limiter = SlidingWindowRateLimiter(limit=2, window_ms=60_000)

    assert limiter.consume("client-a") is None
    assert limiter.consume("client-a") is None
    retry_after = limiter.consume("client-a")

    assert retry_after is not None
    assert retry_after > 0
    assert limiter.consume("client-b") is None
