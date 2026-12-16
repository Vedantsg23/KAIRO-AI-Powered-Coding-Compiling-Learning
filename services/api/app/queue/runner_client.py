"""Client for the runner's internal HTTP API.

POST /v1/jobs answers with NDJSON: progress events, then job_finished.
RunnerPool spreads jobs over several runner machines (CC_RUNNER_URLS).
"""

from __future__ import annotations

import asyncio
import time
from collections.abc import Awaitable, Callable

import httpx

from ..schemas.runner import JobEvent, JobResult, JobSpec


class RunnerError(Exception):
    """The runner could not run the job (unreachable, refused, broken stream)."""


class RunnerUnavailable(RunnerError):
    pass


class RunnerBusy(RunnerError):
    def __init__(self, retry_after_s: int) -> None:
        super().__init__(f"runner at capacity, retry after {retry_after_s}s")
        self.retry_after_s = retry_after_s


ProgressCallback = Callable[[JobEvent], Awaitable[None]]


class RunnerClient:
    def __init__(self, base_url: str, token: str = "", transport: httpx.AsyncBaseTransport | None = None) -> None:
        headers = {"X-Runner-Token": token} if token else {}
        # trust_env=False: never send internal traffic through a user's HTTP proxy.
        self._http = httpx.AsyncClient(base_url=base_url, headers=headers, trust_env=False,
                                       transport=transport, timeout=httpx.Timeout(10.0))
        self._health: tuple[float, dict | None] = (0.0, None)

    async def aclose(self) -> None:
        await self._http.aclose()

    async def run(self, job: JobSpec, on_progress: ProgressCallback) -> JobResult:
        # Longest silence on the stream = the longest step + container overhead.
        longest_step_s = max(step.limits.wall_time_ms for step in job.steps) / 1000
        timeout = httpx.Timeout(10.0, read=longest_step_s + 30.0)
        try:
            async with self._http.stream("POST", "/v1/jobs", json=job.model_dump(mode="json", by_alias=True),
                                         timeout=timeout) as response:
                if response.status_code == 503:
                    raise RunnerBusy(int(response.headers.get("Retry-After", "2")))
                if response.status_code != 200:
                    body = (await response.aread()).decode("utf-8", errors="replace")[:500]
                    raise RunnerError(f"runner answered {response.status_code}: {body}")
                async for line in response.aiter_lines():
                    if not line.strip():
                        continue
                    event = JobEvent.model_validate_json(line)
                    if event.type == "job_finished":
                        if event.result is None:
                            raise RunnerError("runner sent job_finished without a result")
                        return event.result
                    await on_progress(event)
        except httpx.TransportError as exc:  # connection refused, timeout, reset
            raise RunnerUnavailable(f"runner not reachable at {self._http.base_url}: {exc!r}") from exc
        raise RunnerError("runner closed the stream before the job finished")

    async def health(self, max_age_s: float = 5.0) -> dict | None:
        """Runner health, cached briefly; None if unreachable."""
        fetched_at, cached = self._health
        if time.monotonic() - fetched_at < max_age_s:
            return cached
        try:
            response = await self._http.get("/v1/health", timeout=3.0)
            value = response.json() if response.status_code == 200 else None
        except (httpx.HTTPError, ValueError):
            value = None
        self._health = (time.monotonic(), value)
        return value


class RunnerPool:
    """Several runner machines behind one API, with the same interface as RunnerClient.

    Each job goes to the runner with the fewest jobs in flight from this API. A runner
    that is busy passes the job on to the next one; one that cannot be reached is
    skipped for `cooldown_s` and tried last until then. A job is never sent twice once
    a runner has started it (it may have printed output already): from then on, errors
    are reported as they are, and the execution service decides what the student sees.
    """

    def __init__(self, urls: list[str], token: str = "", transport: httpx.AsyncBaseTransport | None = None,
                 cooldown_s: float = 15.0, clock: Callable[[], float] = time.monotonic) -> None:
        if not urls:
            raise ValueError("RunnerPool needs at least one runner URL")
        self.members = [RunnerClient(url, token, transport=transport) for url in urls]
        self.urls = list(urls)
        self.cooldown_s = cooldown_s
        self._clock = clock
        self._in_flight = [0] * len(urls)
        self._down_until = [0.0] * len(urls)

    async def aclose(self) -> None:
        for member in self.members:
            await member.aclose()

    def _order(self) -> list[int]:
        now = self._clock()
        return sorted(range(len(self.members)),
                      key=lambda i: (self._down_until[i] > now, self._in_flight[i], i))

    async def run(self, job: JobSpec, on_progress: ProgressCallback) -> JobResult:
        busy: RunnerBusy | None = None
        failure: RunnerError | None = None
        for i in self._order():
            started = False

            async def relay(event: JobEvent) -> None:
                nonlocal started
                started = True
                await on_progress(event)

            self._in_flight[i] += 1
            try:
                return await self.members[i].run(job, relay)
            except RunnerBusy as exc:
                if busy is None or exc.retry_after_s < busy.retry_after_s:
                    busy = exc
            except RunnerUnavailable as exc:
                if started:
                    raise
                self._down_until[i] = self._clock() + self.cooldown_s
                failure = exc
            finally:
                self._in_flight[i] -= 1
        if busy is not None:
            raise busy
        raise failure or RunnerUnavailable("no runner could be reached")

    async def health(self, max_age_s: float = 5.0) -> dict | None:
        """One report for the pool: a toolchain counts as installed only if every
        reachable runner has it, so a job can go to any of them."""
        reports = await asyncio.gather(*(m.health(max_age_s) for m in self.members))
        up = [r for r in reports if r]
        if not up:
            return None
        names = set().union(*(set((r.get("images") or {}).keys()) for r in up))
        images: dict[str, str | None] = {}
        for name in sorted(names):
            ids = [(r.get("images") or {}).get(name) for r in up]
            images[name] = ids[0] if all(ids) else None
        everyone_ok = len(up) == len(reports) and all(r.get("status") == "ok" for r in up)
        return {
            "status": "ok" if everyone_ok else "degraded",
            "docker": all(bool(r.get("docker", True)) for r in up),
            "images": images,
            "workers": sum(int(r.get("workers") or 0) for r in up),
            "inFlight": sum(int(r.get("inFlight") or 0) for r in up),
            "queueLimit": sum(int(r.get("queueLimit") or 0) for r in up),
            "runners": {"total": len(reports), "up": len(up)},
        }
