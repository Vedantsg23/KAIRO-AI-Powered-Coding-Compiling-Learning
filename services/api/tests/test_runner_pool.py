"""Several runner machines behind one API (CC_RUNNER_URLS): RunnerPool."""

from __future__ import annotations

import asyncio
import json

import httpx
import pytest

from app.config import ApiSettings
from app.main import create_app
from app.queue.runner_client import RunnerBusy, RunnerPool, RunnerUnavailable
from app.schemas.runner import JobSpec, StepResult, Termination

from .conftest import ndjson_response

LIMITS = {"wallTimeMs": 2000, "cpuTimeS": 2, "memoryMb": 128, "pids": 32, "outputKb": 64, "tmpMb": 16, "fileSizeMb": 8}


def job(n: int = 1) -> JobSpec:
    return JobSpec.model_validate({
        "jobId": f"job-{n}", "image": "compiler-copilot/sandbox-gcc:13",
        "files": [{"path": "main.c", "content": "int main(void){return 0;}"}],
        "steps": [{"name": "run", "argv": ["/workspace/main"], "limits": LIMITS}],
    })


def ok(body: dict) -> httpx.Response:
    return ndjson_response(body, [StepResult(name="run", termination=Termination.EXITED, exit_code=0, wall_ms=5,
                                             stdout="hi\n")])


async def ignore(_event) -> None:
    return None


def health(images: dict[str, str | None], status: str = "ok") -> httpx.Response:
    return httpx.Response(200, json={"status": status, "docker": True, "images": images, "workers": 4,
                                     "inFlight": 0, "queueLimit": 8})


class Hosts:
    """A MockTransport that routes by host: {"a": handler, "b": handler}."""

    def __init__(self, **handlers) -> None:
        self.handlers = handlers
        self.jobs: list[str] = []

    def transport(self) -> httpx.MockTransport:
        async def route(request: httpx.Request) -> httpx.Response:
            host = request.url.host
            if request.url.path == "/v1/jobs":
                self.jobs.append(host)
            return await self.handlers[host](request)
        return httpx.MockTransport(route)


def pool(hosts: Hosts, clock=None) -> RunnerPool:
    kwargs = {"clock": clock} if clock else {}
    return RunnerPool(["http://a:8081", "http://b:8081"], "t", transport=hosts.transport(), cooldown_s=30, **kwargs)


async def answer_ok(request: httpx.Request) -> httpx.Response:
    if request.url.path == "/v1/health":
        return health({"compiler-copilot/sandbox-gcc:13": "sha256:1"})
    return ok(json.loads(request.content))


async def test_jobs_go_to_the_least_busy_runner():
    gate = asyncio.Event()

    class Held(httpx.AsyncByteStream):
        def __init__(self, inner: httpx.Response) -> None:
            self.inner = inner

        async def __aiter__(self):
            await gate.wait()
            yield self.inner.content

        async def aclose(self) -> None:
            return None

    async def slow(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, stream=Held(ok(json.loads(request.content))))

    hosts = Hosts(a=slow, b=answer_ok)
    p = pool(hosts)
    first = asyncio.create_task(p.run(job(1), ignore))  # runner a is idle: it gets the first job
    await asyncio.sleep(0.05)
    second = await p.run(job(2), ignore)                  # a has one in flight: b gets this one
    assert second.job_id == "job-2"
    gate.set()
    assert (await first).job_id == "job-1"
    assert hosts.jobs == ["a", "b"]
    await p.aclose()


async def test_an_unreachable_runner_is_skipped_and_rested():
    now = [100.0]

    async def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    hosts = Hosts(a=down, b=answer_ok)
    p = pool(hosts, clock=lambda: now[0])
    assert (await p.run(job(1), ignore)).job_id == "job-1"
    assert hosts.jobs == ["a", "b"]
    await p.run(job(2), ignore)                       # a is resting: b first, a not even asked
    assert hosts.jobs == ["a", "b", "b"]
    now[0] += 31                                      # after the cool-down a is tried again
    await p.run(job(3), ignore)
    assert hosts.jobs == ["a", "b", "b", "a", "b"]
    await p.aclose()


async def test_busy_everywhere_reports_the_shortest_wait():
    async def busy_a(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, headers={"Retry-After": "5"})

    async def busy_b(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, headers={"Retry-After": "2"})

    p = pool(Hosts(a=busy_a, b=busy_b))
    with pytest.raises(RunnerBusy) as info:
        await p.run(job(), ignore)
    assert info.value.retry_after_s == 2
    await p.aclose()


async def test_a_started_job_is_never_sent_to_a_second_runner():
    class Broken(httpx.AsyncByteStream):
        def __init__(self, body: dict) -> None:
            self.body = body

        async def __aiter__(self):
            yield (json.dumps({"type": "step_started", "jobId": self.body["jobId"], "step": "run"}) + "\n").encode()
            raise httpx.ReadError("connection reset")

        async def aclose(self) -> None:
            return None

    async def breaks(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, stream=Broken(json.loads(request.content)))

    hosts = Hosts(a=breaks, b=answer_ok)
    p = pool(hosts)
    seen = []

    async def progress(event) -> None:
        seen.append(event.type)

    with pytest.raises(RunnerUnavailable):
        await p.run(job(), progress)
    assert seen == ["step_started"]
    assert hosts.jobs == ["a"]  # not run again on b: it may have printed output already
    await p.aclose()


async def test_health_counts_a_toolchain_only_if_every_runner_has_it():
    async def a(request: httpx.Request) -> httpx.Response:
        return health({"compiler-copilot/sandbox-gcc:13": "sha256:1", "compiler-copilot/sandbox-java:21": "sha256:2"})

    async def b(request: httpx.Request) -> httpx.Response:
        return health({"compiler-copilot/sandbox-gcc:13": "sha256:1", "compiler-copilot/sandbox-java:21": None},
                      status="degraded")

    p = pool(Hosts(a=a, b=b))
    report = await p.health()
    assert report["images"] == {"compiler-copilot/sandbox-gcc:13": "sha256:1", "compiler-copilot/sandbox-java:21": None}
    assert report["status"] == "degraded"
    assert report["runners"] == {"total": 2, "up": 2}
    assert report["workers"] == 8
    await p.aclose()

    async def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    p = pool(Hosts(a=down, b=a))
    report = await p.health()
    assert report["runners"] == {"total": 2, "up": 1}
    assert report["status"] == "degraded"
    await p.aclose()
    assert await pool(Hosts(a=down, b=down)).health() is None


def test_the_api_uses_a_pool_when_several_runner_urls_are_set():
    async def route(request: httpx.Request) -> httpx.Response:
        return await answer_ok(request)

    settings = ApiSettings(runner_urls="http://a:8081, http://b:8081", runner_token="t")
    from fastapi.testclient import TestClient

    with TestClient(create_app(settings, runner_transport=httpx.MockTransport(route))) as client:
        runner = client.app.state.executions.runner
        assert isinstance(runner, RunnerPool)
        assert runner.urls == ["http://a:8081", "http://b:8081"]
        assert client.get("/api/v1/health").json()["runner"]["runners"] == {"total": 2, "up": 2}
