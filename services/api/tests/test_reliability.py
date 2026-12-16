"""Circuit breaker, retries, stopping runs, per-account limits and metrics."""

from __future__ import annotations

import asyncio
import threading
import time

import httpx
import pytest

from app.accounts import AccountVerifier
from app.ai.providers import Completion, FallbackProvider, ProviderError
from app.ai.reliability import RESTING, ResilientProvider, harden
from app.ai.service import RateLimited, RateLimiter
from app.resilience import CircuitBreaker, CircuitOpen, backoff_s
from app.schemas.runner import StepResult, Termination

from .conftest import FakeRunner, ndjson_response, wait_until_terminal

HELLO = '#include <stdio.h>\nint main(void) { printf("hi\\n"); return 0; }\n'


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


# ------------------------------------------------------------ circuit breaker


def test_breaker_opens_after_threshold_and_recovers_after_cooldown():
    clock = Clock()
    breaker = CircuitBreaker("runner", threshold=3, cooldown_s=10, clock=clock)
    for _ in range(2):
        breaker.before_call()
        breaker.record_failure()
    assert breaker.state == "closed"
    breaker.before_call()
    breaker.record_failure()
    assert breaker.state == "open"
    with pytest.raises(CircuitOpen) as refused:
        breaker.before_call()
    assert refused.value.retry_after_s == 10
    clock.now += 10
    assert breaker.state == "half-open"
    breaker.before_call()  # the one trial call
    with pytest.raises(CircuitOpen):
        breaker.before_call()  # a second caller during the trial is refused
    breaker.record_success()
    assert breaker.state == "closed"
    breaker.before_call()


def test_a_failed_trial_opens_the_circuit_again():
    clock = Clock()
    breaker = CircuitBreaker("ai", threshold=1, cooldown_s=5, clock=clock)
    breaker.record_failure()
    clock.now += 5
    breaker.before_call()
    breaker.record_failure()
    assert breaker.state == "open"
    assert breaker.opened_total == 1


def test_success_resets_the_failure_count():
    breaker = CircuitBreaker("x", threshold=2, cooldown_s=5, clock=Clock())
    breaker.record_failure()
    breaker.record_success()
    breaker.record_failure()
    assert breaker.state == "closed"


def test_backoff_grows_is_capped_and_jittered():
    assert backoff_s(1, rng=lambda: 0.5) == pytest.approx(0.5)
    assert backoff_s(2, rng=lambda: 0.5) == pytest.approx(1.0)
    assert backoff_s(10, rng=lambda: 0.5) == pytest.approx(4.0)
    assert 0.375 <= backoff_s(1, rng=lambda: 0.0) <= 0.5 <= backoff_s(1, rng=lambda: 1.0) <= 0.625


# --------------------------------------------------------- AI provider retries


class ScriptedProvider:
    """Raises the scripted errors in order, then answers."""

    def __init__(self, name: str, errors: list[ProviderError], pieces: tuple[str, ...] = ("ok",)) -> None:
        self.name, self.model = name, f"{name}-model"
        self.errors = list(errors)
        self.pieces = pieces
        self.calls = 0

    async def complete(self, **_) -> Completion:
        self.calls += 1
        if self.errors:
            raise self.errors.pop(0)
        return Completion(text="".join(self.pieces))

    async def stream(self, **_):
        self.calls += 1
        if self.errors:
            raise self.errors.pop(0)
        for piece in self.pieces:
            yield piece


async def _no_sleep(_: float) -> None:
    return None


def outage() -> ProviderError:
    return ProviderError("The AI provider is overloaded or unavailable. Try again shortly.", 1, retryable=True)


ARGS = {"system": "s", "messages": [], "max_tokens": 10}


@pytest.mark.asyncio
async def test_an_outage_is_asked_again():
    inner = ScriptedProvider("gemini", [outage()])
    provider = ResilientProvider(inner, CircuitBreaker("ai", 5, 60), retries=1, sleep=_no_sleep)
    assert (await provider.complete(**ARGS)).text == "ok"
    assert inner.calls == 2


@pytest.mark.asyncio
async def test_a_refusal_that_would_repeat_is_not_retried():
    inner = ScriptedProvider("gemini", [ProviderError("bad key")])
    provider = ResilientProvider(inner, CircuitBreaker("ai", 5, 60), retries=3, sleep=_no_sleep)
    with pytest.raises(ProviderError, match="bad key"):
        await provider.complete(**ARGS)
    assert inner.calls == 1


@pytest.mark.asyncio
async def test_repeated_outages_rest_the_provider():
    inner = ScriptedProvider("gemini", [outage() for _ in range(10)])
    provider = ResilientProvider(inner, CircuitBreaker("ai", 2, 60), retries=0, sleep=_no_sleep)
    for _ in range(2):
        with pytest.raises(ProviderError):
            await provider.complete(**ARGS)
    with pytest.raises(ProviderError) as resting:
        await provider.complete(**ARGS)
    assert resting.value.public == RESTING
    assert inner.calls == 2  # the resting provider was not called


@pytest.mark.asyncio
async def test_the_backup_answers_while_the_first_provider_rests():
    first = ScriptedProvider("gemini", [outage() for _ in range(10)])
    backup = ScriptedProvider("gateway", [])
    hardened, breakers = harden(FallbackProvider([first, backup]), retries=0, threshold=1, cooldown_s=60)
    assert isinstance(hardened, FallbackProvider) and len(breakers) == 2
    for p in hardened.providers:
        p._sleep = _no_sleep  # type: ignore[attr-defined]
    assert (await hardened.complete(**ARGS)).text == "ok"
    assert (await hardened.complete(**ARGS)).text == "ok"
    assert first.calls == 1  # rested after its first outage


@pytest.mark.asyncio
async def test_a_stream_is_retried_only_before_it_wrote_anything():
    inner = ScriptedProvider("gemini", [outage()], pieces=("a", "b"))
    provider = ResilientProvider(inner, CircuitBreaker("ai", 5, 60), retries=1, sleep=_no_sleep)
    assert "".join([p async for p in provider.stream(**ARGS)]) == "ab"
    assert inner.calls == 2

    class Halfway(ScriptedProvider):
        async def stream(self, **_):
            self.calls += 1
            yield "a"
            raise outage()

    halfway = Halfway("gemini", [])
    provider = ResilientProvider(halfway, CircuitBreaker("ai", 5, 60), retries=3, sleep=_no_sleep)
    with pytest.raises(ProviderError):
        async for _ in provider.stream(**ARGS):
            pass
    assert halfway.calls == 1


# --------------------------------------------------------------- stopping runs


class BlockingRunner(FakeRunner):
    """A runner whose run step only finishes when released."""

    def __init__(self) -> None:
        super().__init__()
        self.release = threading.Event()
        self.disconnected = threading.Event()

    def handler(self, request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/health":
            return super().handler(request)
        self.jobs.append(request.content)
        runner = self

        class Body(httpx.AsyncByteStream):
            async def __aiter__(self):
                yield b'{"type":"step_started","jobId":"j","step":"compile"}\n'
                deadline = time.monotonic() + 5
                while not runner.release.is_set() and time.monotonic() < deadline:
                    await asyncio.sleep(0.01)
                yield b"\n"

            async def aclose(self) -> None:
                runner.disconnected.set()

        return httpx.Response(200, stream=Body(), headers={"content-type": "application/x-ndjson"})


def test_a_waiting_run_can_be_stopped(make_client):
    client = make_client(FakeRunner(), dispatch_workers=0)  # nothing is dispatched
    execution = client.post("/api/v1/executions", json={"languageId": "c", "source": HELLO}).json()
    assert execution["state"] == "QUEUED"
    stopped = client.post(f"/api/v1/executions/{execution['id']}/cancel")
    assert stopped.status_code == 200
    body = stopped.json()
    assert body["state"] == "CANCELLED" and body["terminal"] is True
    assert body["error"] == "Stopped before it finished."
    again = client.post(f"/api/v1/executions/{execution['id']}/cancel").json()
    assert again["state"] == "CANCELLED"  # stopping twice is harmless


def test_a_running_run_can_be_stopped(make_client):
    runner = BlockingRunner()
    client = make_client(runner=runner)
    execution = client.post("/api/v1/executions", json={"languageId": "c", "source": HELLO}).json()
    deadline = time.monotonic() + 5
    while client.get(f"/api/v1/executions/{execution['id']}").json()["state"] in ("QUEUED", "STARTING"):
        assert time.monotonic() < deadline
        time.sleep(0.02)
    body = client.post(f"/api/v1/executions/{execution['id']}/cancel").json()
    assert body["state"] == "CANCELLED"
    assert "FAILED" not in body["steps"].__repr__()  # a stopped step is not reported as failed
    deadline = time.monotonic() + 5
    while not runner.disconnected.is_set():  # stopping closed the stream to the runner
        assert time.monotonic() < deadline
        time.sleep(0.02)
    runner.release.set()
    final = wait_until_terminal(client, execution["id"])
    assert final["state"] == "CANCELLED"  # nothing later overwrites it


def test_stopping_an_unknown_run_is_404(make_client):
    client = make_client(FakeRunner())
    assert client.post("/api/v1/executions/exe_000000000000000000000000/cancel").status_code == 404


def test_finished_runs_are_not_changed_by_stop(make_client):
    client = make_client(FakeRunner())
    execution = client.post("/api/v1/executions", json={"languageId": "c", "source": HELLO}).json()
    done = wait_until_terminal(client, execution["id"])
    assert client.post(f"/api/v1/executions/{execution['id']}/cancel").json()["state"] == done["state"]


# ------------------------------------------------------------ runner retries


def test_an_unreachable_runner_is_asked_again(make_client):
    calls = {"n": 0}
    ok = FakeRunner()

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/jobs":
            calls["n"] += 1
            if calls["n"] == 1:
                raise httpx.ConnectError("refused")
        return ok.handler(request)

    client = make_client(transport=httpx.MockTransport(handler))
    execution = client.post("/api/v1/executions", json={"languageId": "c", "source": HELLO}).json()
    assert wait_until_terminal(client, execution["id"])["state"] == "SUCCEEDED"
    assert calls["n"] == 2
    metrics = client.get("/api/v1/metrics").text
    assert 'kairo_runner_retries_total{reason="unreachable"} 1' in metrics


def test_a_runner_that_keeps_failing_opens_the_circuit(make_client):
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/health":
            return FakeRunner().handler(request)
        raise httpx.ConnectError("refused")

    client = make_client(transport=httpx.MockTransport(handler), runner_retries=0, runner_breaker_threshold=2,
                         runner_breaker_cooldown_s=60)
    for _ in range(2):
        execution = client.post("/api/v1/executions", json={"languageId": "c", "source": HELLO}).json()
        assert wait_until_terminal(client, execution["id"])["state"] == "INTERNAL_ERROR"
    refused = client.post("/api/v1/executions", json={"languageId": "c", "source": HELLO})
    assert refused.status_code == 503
    assert "not reachable right now" in refused.json()["detail"]
    assert int(refused.headers["retry-after"]) > 0
    assert client.get("/api/v1/health").json()["circuits"]["runner"]["state"] == "open"


def test_no_retry_once_a_step_has_started(make_client):
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/health":
            return FakeRunner().handler(request)
        calls["n"] += 1
        body = b'{"type":"step_started","jobId":"j","step":"compile"}\n'
        return httpx.Response(200, content=body, headers={"content-type": "application/x-ndjson"})

    client = make_client(transport=httpx.MockTransport(handler))
    execution = client.post("/api/v1/executions", json={"languageId": "c", "source": HELLO}).json()
    assert wait_until_terminal(client, execution["id"])["state"] == "INTERNAL_ERROR"
    assert calls["n"] == 1  # the program is never run a second time


# ------------------------------------------------------- per-account limits


def test_signed_in_accounts_have_their_own_limits():
    limiter = RateLimiter(per_minute=1, per_day=100, daily_budget=1000, user_per_minute=3, user_per_day=100)
    for _ in range(3):
        limiter.acquire("user:1", now=0.0)
    with pytest.raises(RateLimited):
        limiter.acquire("user:1", now=0.0)
    limiter.acquire("user:2", now=0.0)  # another account is counted separately
    limiter.acquire("10.0.0.1", now=0.0)
    with pytest.raises(RateLimited):
        limiter.acquire("10.0.0.1", now=0.0)  # guests keep the guest limit


@pytest.mark.asyncio
async def test_account_tokens_are_verified_with_supabase_and_cached():
    seen: list[str] = []
    user = "4b6f3c1e-6c1a-4c55-9f43-2b7a5d1e9a10"

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.headers["authorization"])
        assert request.url.path == "/auth/v1/user" and request.headers["apikey"] == "pub-key"
        if request.headers["authorization"] == "Bearer good-token-0123456789":
            return httpx.Response(200, json={"id": user})
        return httpx.Response(401, json={"msg": "invalid JWT"})

    http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    verifier = AccountVerifier("https://project.supabase.co", "pub-key", http)
    assert await verifier.user_id("Bearer good-token-0123456789") == user
    assert await verifier.user_id("Bearer good-token-0123456789") == user
    assert await verifier.user_id("Bearer forged-token-0123456789") is None
    assert await verifier.user_id(None) is None
    assert await verifier.user_id("Basic abc") is None
    assert len(seen) == 2  # the good token was asked about once
    await http.aclose()
    assert await AccountVerifier("", "", httpx.AsyncClient()).user_id("Bearer good-token-0123456789") is None


# ------------------------------------------------------------------ metrics


def test_metrics_and_request_ids(make_client):
    client = make_client(FakeRunner())
    execution = client.post("/api/v1/executions", json={"languageId": "c", "source": HELLO},
                            headers={"X-Request-ID": "trace-abc-123"})
    assert execution.headers["x-request-id"] == "trace-abc-123"
    wait_until_terminal(client, execution.json()["id"])
    text = client.get("/api/v1/metrics").text
    assert 'kairo_runs_total{language="c",state="SUCCEEDED"} 1' in text
    assert "kairo_queue_depth 0" in text
    assert 'kairo_circuit_open{name="runner"} 0' in text
    assert client.get("/api/v1/health").headers["x-request-id"]  # a new id when none was sent


def test_metrics_can_require_a_token(make_client):
    client = make_client(FakeRunner(), metrics_token="s3cret-token")
    assert client.get("/api/v1/metrics").status_code == 401
    assert client.get("/api/v1/metrics", headers={"Authorization": "Bearer s3cret-token"}).status_code == 200


def test_runs_and_steps_reported_by_a_runner_still_work(make_client):
    """The normal path is unchanged: a runner that answers is used once."""
    runner = FakeRunner(lambda job: ndjson_response(job, [
        StepResult(name="compile", termination=Termination.EXITED, exit_code=0, wall_ms=10),
        StepResult(name="run", termination=Termination.EXITED, exit_code=0, wall_ms=5, stdout="hi\n"),
    ]))
    client = make_client(runner)
    execution = client.post("/api/v1/executions", json={"languageId": "c", "source": HELLO}).json()
    assert wait_until_terminal(client, execution["id"])["state"] == "SUCCEEDED"
    assert len(runner.jobs) == 1


def test_the_event_loop_helpers_are_importable():
    # asyncio is used by the service for retries; keep the import honest.
    assert asyncio.iscoroutinefunction(_no_sleep)


def test_leaving_the_stream_early_stops_the_run(make_client):
    """Closing POST /executions/run before the end (Stop on a serverless host, a new run,
    a closed tab) stops the run on the instance that runs it."""
    from app.api.v1.executions import follow

    runner = BlockingRunner()
    client = make_client(runner=runner)
    service = client.app.state.executions
    execution = client.post("/api/v1/executions", json={"languageId": "c", "source": HELLO}).json()
    deadline = time.monotonic() + 5
    while client.get(f"/api/v1/executions/{execution['id']}").json()["state"] in ("QUEUED", "STARTING"):
        assert time.monotonic() < deadline
        time.sleep(0.02)

    async def read_one_then_leave() -> str:
        stream = follow(service, client.app.state.evidence, execution["id"], service.subscribe(execution["id"]))
        first = await stream.__anext__()
        await stream.aclose()
        return first

    first = client.portal.call(read_one_then_leave)
    assert '"state": "COMPILING"' in first or '"state":"COMPILING"' in first or "RUNNING" in first
    assert client.get(f"/api/v1/executions/{execution['id']}").json()["state"] == "CANCELLED"
    deadline = time.monotonic() + 5
    while not runner.disconnected.is_set():  # and the runner was told to stop
        assert time.monotonic() < deadline
        time.sleep(0.02)
    runner.release.set()


def test_a_stream_that_ends_normally_leaves_the_result_alone(make_client):
    from app.api.v1.executions import follow

    client = make_client(FakeRunner())
    service = client.app.state.executions
    execution = client.post("/api/v1/executions", json={"languageId": "c", "source": HELLO}).json()
    done = wait_until_terminal(client, execution["id"])

    async def read_all() -> list[str]:
        return [line async for line in follow(service, client.app.state.evidence, execution["id"],
                                              service.subscribe(execution["id"]))]

    lines = client.portal.call(read_all)
    assert len(lines) == 1 and done["state"] in lines[0]
    assert client.get(f"/api/v1/executions/{execution['id']}").json()["state"] == done["state"]
