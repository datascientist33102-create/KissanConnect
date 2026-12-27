"""One error shape for the whole API: {"error", "code", "requestId"}."""

import logging
from collections.abc import Mapping

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DataError
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("app.errors")

_DEFAULT_CODES = {
    400: "bad_request",
    401: "unauthenticated",
    403: "forbidden",
    404: "not_found",
    405: "method_not_allowed",
    409: "conflict",
    413: "payload_too_large",
    422: "invalid_request",
    429: "rate_limited",
    502: "upstream_unavailable",
    503: "service_unavailable",
}


class ApiError(Exception):
    """An expected failure. `message` is shown to users, so keep internals out of it."""

    def __init__(
        self, status: int, code: str, message: str, headers: Mapping[str, str] | None = None
    ):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.headers = dict(headers or {})


def error_response(
    request: Request,
    status: int,
    code: str,
    message: str,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    request_id = getattr(request.state, "request_id", None)
    return JSONResponse(
        status_code=status,
        content={"error": message, "code": code, "requestId": request_id},
        headers=dict(headers or {}),
    )


async def _handle_api_error(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, ApiError)
    return error_response(request, exc.status, exc.code, exc.message, exc.headers)


async def _handle_http_error(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, StarletteHTTPException)
    code = _DEFAULT_CODES.get(exc.status_code, "error")
    return error_response(request, exc.status_code, code, str(exc.detail), exc.headers)


async def _handle_unstorable_text(request: Request, exc: Exception) -> JSONResponse:
    """Text with a zero byte or half a character. Valid JSON, but no database can keep it."""
    logger.info("text refused", extra={"reason": type(exc).__name__})
    return error_response(
        request, 422, "invalid_request", "Some of the information sent is not valid."
    )


async def _handle_validation_error(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)
    # Name the fields, but never echo the submitted values back.
    fields = sorted({str(item["loc"][-1]) for item in exc.errors() if item.get("loc")})
    logger.info("validation failed", extra={"fields": fields})
    return error_response(
        request, 422, "invalid_request", "Some of the information sent is not valid."
    )


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(ApiError, _handle_api_error)
    app.add_exception_handler(StarletteHTTPException, _handle_http_error)
    app.add_exception_handler(RequestValidationError, _handle_validation_error)
    app.add_exception_handler(DataError, _handle_unstorable_text)
    app.add_exception_handler(UnicodeEncodeError, _handle_unstorable_text)
