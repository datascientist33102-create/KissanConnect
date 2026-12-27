"""Measure how the running API answers many farmers at once. Reads public pages only.

The forecast is left out: it has a lower limit of its own per network.

    .venv\\Scripts\\python.exe scripts\\load_test.py [http://127.0.0.1:8000] [people] [seconds]

Start the API with API_RATE_LIMIT=1000000 first: all requests come from this one computer.
"""

import asyncio
import statistics
import sys
import time
from collections import Counter

import httpx

PATHS = (
    "/api/v1/mandi",
    "/api/v1/weather/districts",
    "/api/v1/schemes",
    "/api/v1/pest/catalog",
    "/api/v1/pest/risk-map?pest=wheat_yellow_rust",
)
P95_LIMIT_MS = 800
WARM_UP_SECONDS = 5  # a server that has just started opens its database connections first


async def person(client: httpx.AsyncClient, start: int, until: float, results: list) -> None:
    """Opens one page after another, with the short pause of somebody who reads."""
    turn = start
    while time.monotonic() < until:
        path = PATHS[turn % len(PATHS)]
        turn += 1
        began = time.perf_counter()
        try:
            status = (await client.get(path)).status_code
        except httpx.HTTPError as exc:
            status = type(exc).__name__
        results.append((path, status, (time.perf_counter() - began) * 1000))
        await asyncio.sleep(0.5)


async def main(base: str, people: int, seconds: int) -> int:
    results: list[tuple[str, object, float]] = []
    ignored: list[tuple[str, object, float]] = []
    limits = httpx.Limits(max_connections=people)
    async with httpx.AsyncClient(base_url=base, timeout=20, limits=limits) as client:
        until = time.monotonic() + WARM_UP_SECONDS
        await asyncio.gather(*(person(client, n, until, ignored) for n in range(people)))
        until = time.monotonic() + seconds
        await asyncio.gather(*(person(client, n, until, results) for n in range(people)))
    slow = False
    for path in PATHS:
        times = [ms for name, status, ms in results if name == path and status == 200]
        if len(times) < 2:
            print(f"{path:50} no good answers")
            slow = True
            continue
        p95 = statistics.quantiles(times, n=20)[-1]
        slow = slow or p95 > P95_LIMIT_MS
        median = statistics.median(times)
        print(f"{path:50}{len(times):6} answers  median {median:5.0f} ms  p95 {p95:5.0f} ms")
    outcome = Counter(status for _, status, _ in results)
    rate = len(results) / seconds
    print(f"{people} people, {rate:.0f} requests per second, outcomes {dict(outcome)}")
    return 1 if slow or set(outcome) != {200} else 0


if __name__ == "__main__":
    given = sys.argv[1:]
    sys.exit(
        asyncio.run(
            main(
                given[0] if given else "http://127.0.0.1:8000",
                int(given[1]) if len(given) > 1 else 50,
                int(given[2]) if len(given) > 2 else 20,
            )
        )
    )
