import logging
import re
from time import perf_counter
from uuid import uuid4

from starlette.datastructures import MutableHeaders
from starlette.exceptions import HTTPException
from starlette.requests import Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.errors import error_response
from app.logging_config import request_id_var
from app.services.advisor_store import client_network
from app.services.rate_limit import SlidingWindowRateLimiter

logger = logging.getLogger("app.request")
LIMIT_WINDOW_MS = 5 * 60 * 1000
UNLIMITED_PATHS = ("/api/health", "/api/ready")  # asked by monitoring
MAX_BODY = 256 * 1024
MAX_PHOTO_BODY = 10 * 1024 * 1024
# Answers of the API are data. A browser that opens one directly must run nothing in it.
API_POLICY = "default-src 'none'; frame-ancestors 'none'"
DOCS_PATHS = ("/docs", "/redoc")  # development only
PHOTO_PATHS = re.compile(r"/api/v1/(pest/reports(/[^/]+/photo)?|photo-checks)")


class RequestContextMiddleware:
    """Assign a request ID, log each request, and turn crashes into a safe 500.

    It sits inside CORSMiddleware so that error responses keep their CORS headers.
    The ID is always generated here: a client-supplied one could forge log entries.
    """

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request_id = uuid4().hex
        scope.setdefault("state", {})["request_id"] = request_id
        token = request_id_var.set(request_id)
        started = perf_counter()
        status = 500
        response_started = False

        async def send_with_headers(message: Message) -> None:
            nonlocal status, response_started
            if message["type"] == "http.response.start":
                status = message["status"]
                response_started = True
                headers = MutableHeaders(scope=message)
                headers["X-Request-ID"] = request_id
                headers["X-Content-Type-Options"] = "nosniff"
                headers["Referrer-Policy"] = "no-referrer"
                headers.setdefault("Cache-Control", "no-store")
                if scope["path"] not in DOCS_PATHS:
                    headers["Content-Security-Policy"] = API_POLICY
            await send(message)

        try:
            await self.app(scope, receive, send_with_headers)
        except Exception:
            logger.exception("unhandled error")
            if response_started:
                raise
            response = error_response(
                Request(scope), 500, "internal_error", "Something went wrong. Please try again."
            )
            await response(scope, receive, send_with_headers)
        finally:
            logger.info(
                "request",
                extra={
                    "method": scope["method"],
                    "path": scope["path"],
                    "status": status,
                    "ms": round((perf_counter() - started) * 1000),
                },
            )
            request_id_var.reset(token)


class RequestLimitMiddleware:
    """An upper bound per network for the whole API; costly routes have their own, lower limits.

    Many phones share one address at a Pakistani mobile provider, so the bound is generous.
    """

    def __init__(self, app: ASGIApp, limit: int):
        self.app = app
        self.limiter = SlidingWindowRateLimiter(limit, LIMIT_WINDOW_MS)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["path"] in UNLIMITED_PATHS:
            await self.app(scope, receive, send)
            return
        host = scope["client"][0] if scope.get("client") else "unknown"
        wait = self.limiter.consume(client_network(host))
        if wait is None:
            await self.app(scope, receive, send)
            return
        response = error_response(
            Request(scope), 429, "rate_limited", "Too many requests.", {"Retry-After": str(wait)}
        )
        await response(scope, receive, send)


class BodyLimitMiddleware:
    """Refuse oversized requests, including ones that do not declare their size."""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        limit = MAX_PHOTO_BODY if PHOTO_PATHS.fullmatch(scope["path"]) else MAX_BODY
        declared = dict(scope["headers"]).get(b"content-length", b"0")
        if not declared.isdigit() or int(declared) > limit:
            response = error_response(
                Request(scope), 413, "too_large", "This is too large to send."
            )
            await response(scope, receive, send)
            return
        received = 0

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > limit:
                raise HTTPException(413, "This is too large to send.")
            return message

        await self.app(scope, limited_receive, send)
