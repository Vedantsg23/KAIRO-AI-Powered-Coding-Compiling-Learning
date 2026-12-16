"""Request logging with a request id, and an optional JSON log format.

Every API request gets an id (the caller's X-Request-ID when it is a sane
token, else a new one), returned in the X-Request-ID response header and
written on one log line with the method, path, status and duration. Bodies,
code, input, query strings and client addresses are never logged.

CC_LOG_FORMAT=json writes one JSON object per line, for log collectors.
"""

from __future__ import annotations

import json
import logging
import re
import secrets
import time
from contextvars import ContextVar

from .metrics import Metrics

request_id: ContextVar[str] = ContextVar("request_id", default="-")
_SANE_ID = re.compile(r"[A-Za-z0-9._-]{8,64}")
log = logging.getLogger("api.requests")


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry = {
            "time": self.formatTime(record, "%Y-%m-%dT%H:%M:%S"),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "requestId": request_id.get(),
        }
        for key in ("method", "path", "status", "durationMs"):
            if hasattr(record, key):
                entry[key] = getattr(record, key)
        if record.exc_info:
            entry["error"] = self.formatException(record.exc_info)
        return json.dumps(entry, ensure_ascii=False)


def configure_logging(fmt: str = "text") -> None:
    root = logging.getLogger()
    if fmt == "json":
        handler = logging.StreamHandler()
        handler.setFormatter(JsonFormatter())
        root.handlers[:] = [handler]
    elif not root.handlers:
        logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    root.setLevel(logging.INFO)


def route_group(path: str) -> str:
    """A low-cardinality name for metrics: /api/v1/executions/exe_1/cancel -> executions."""
    parts = path.split("/")
    return parts[3] if len(parts) > 3 and parts[1] == "api" and parts[2] == "v1" and parts[3] else "other"


class RequestLog:
    """Pure ASGI middleware, so streamed responses pass through untouched."""

    def __init__(self, app, metrics: Metrics) -> None:
        self.app = app
        self.metrics = metrics

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http" or not scope.get("path", "").startswith("/api/"):
            await self.app(scope, receive, send)
            return
        given = dict(scope.get("headers") or []).get(b"x-request-id", b"").decode("latin-1")
        rid = given if _SANE_ID.fullmatch(given) else secrets.token_hex(8)
        token = request_id.set(rid)
        started = time.perf_counter()
        status = 500

        async def send_with_id(message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                message = {**message, "headers": [*message.get("headers", []), (b"x-request-id", rid.encode())]}
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        finally:
            ms = round((time.perf_counter() - started) * 1000, 1)
            path = scope["path"]
            self.metrics.inc("kairo_http_requests_total", method=scope["method"], group=route_group(path),
                             status=f"{status // 100}xx")
            log.info("%s %s %s %.1fms", scope["method"], path, status, ms,
                     extra={"method": scope["method"], "path": path, "status": status, "durationMs": ms})
            request_id.reset(token)
