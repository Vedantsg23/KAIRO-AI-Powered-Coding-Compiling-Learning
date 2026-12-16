"""GET /api/v1/metrics: counters and gauges in Prometheus text format.

Counts only (runs by language and state, Saarthi requests by outcome, retries,
queue depth, circuit breakers); no code, input, ids or addresses. When
CC_METRICS_TOKEN is set, callers must send "Authorization: Bearer <token>".
"""

from __future__ import annotations

import hmac

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, PlainTextResponse

router = APIRouter(tags=["health"])


@router.get("/metrics", response_class=PlainTextResponse)
async def metrics(request: Request):
    settings = request.app.state.settings
    secret = settings.metrics_token.get_secret_value().strip() if settings.metrics_token else ""
    if secret:
        given = request.headers.get("authorization", "")
        if not hmac.compare_digest(given.encode(), f"Bearer {secret}".encode()):
            return JSONResponse(status_code=401, content={"detail": "unauthorized"})
    service = request.app.state.executions
    breakers = [service.breaker, *request.app.state.ai_breakers]
    gauges = {
        "kairo_queue_depth": [({}, float(service.queue_depth()))],
        "kairo_runs_in_progress": [({}, float(service.in_progress()))],
        "kairo_circuit_open": [({"name": b.name}, 1.0 if b.state == "open" else 0.0) for b in breakers],
        "kairo_circuit_opened_total": [({"name": b.name}, float(b.opened_total)) for b in breakers],
    }
    return PlainTextResponse(request.app.state.metrics.render(gauges),
                             media_type="text/plain; version=0.0.4; charset=utf-8",
                             headers={"Cache-Control": "no-store"})
