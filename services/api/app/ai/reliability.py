"""Retries and a circuit breaker around one AI provider.

* An outage (timeout, unreachable, 5xx, 429) is retried a little later, up to
  `retries` times, but only before any part of an answer was sent: a streamed
  answer is never restarted halfway.
* After `threshold` outages in a row the provider is given a break: for
  `cooldown_s` seconds Saarthi answers at once that the AI is resting, and with
  a backup provider (FallbackProvider) the backup answers instead.
* Refusals that would repeat (bad key, unknown model, no credit, an unreadable
  answer) are passed on as they are: retrying them would only waste quota.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator, Awaitable, Callable

from ..resilience import CircuitBreaker, CircuitOpen, backoff_s
from .providers import Completion, Provider, ProviderError, ToolSpec

log = logging.getLogger("saarthi.reliability")

RESTING = ("Saarthi's AI service is not answering right now, so Saarthi is taking a short break. "
           "Try again in a minute. The quick notes and fixes still work.")
MAX_WAIT_S = 5  # a provider asking us to wait longer than this is not retried now


class ResilientProvider:
    def __init__(self, provider: Provider, breaker: CircuitBreaker, retries: int = 1,
                 sleep: Callable[[float], Awaitable[None]] = asyncio.sleep) -> None:
        self.inner = provider
        self.breaker = breaker
        self.retries = max(0, retries)
        self._sleep = sleep
        self.name = provider.name
        self.model = provider.model

    def _admit(self) -> None:
        try:
            self.breaker.before_call()
        except CircuitOpen as exc:
            raise ProviderError(RESTING, exc.retry_after_s, retryable=True) from exc

    def _may_retry(self, exc: ProviderError, attempt: int) -> bool:
        return (exc.retryable and attempt < self.retries
                and (exc.retry_after_s is None or exc.retry_after_s <= MAX_WAIT_S))

    async def complete(self, *, system: str, messages: list[dict], max_tokens: int,
                       tool: ToolSpec | None = None) -> Completion:
        attempt = 0
        while True:
            self._admit()
            try:
                result = await self.inner.complete(system=system, messages=messages, max_tokens=max_tokens,
                                                   tool=tool)
            except ProviderError as exc:
                self._record(exc)
                if not self._may_retry(exc, attempt):
                    raise
                attempt += 1
                log.info("%s: retry %d after an outage (%s)", self.name, attempt, exc.public)
                await self._sleep(backoff_s(attempt))
                continue
            self.breaker.record_success()
            return result

    async def stream(self, *, system: str, messages: list[dict], max_tokens: int) -> AsyncIterator[str]:
        attempt = 0
        while True:
            self._admit()
            wrote = False
            try:
                async for piece in self.inner.stream(system=system, messages=messages, max_tokens=max_tokens):
                    wrote = True
                    yield piece
            except ProviderError as exc:
                self._record(exc)
                if wrote or not self._may_retry(exc, attempt):
                    raise
                attempt += 1
                log.info("%s: retry %d after an outage (%s)", self.name, attempt, exc.public)
                await self._sleep(backoff_s(attempt))
                continue
            self.breaker.record_success()
            return

    def _record(self, exc: ProviderError) -> None:
        if exc.retryable:
            self.breaker.record_failure()
        else:
            self.breaker.record_success()  # it answered: the service itself is up


def harden(provider: Provider | None, retries: int, threshold: int,
           cooldown_s: float) -> tuple[Provider | None, list[CircuitBreaker]]:
    """Wrap each provider (each member of a FallbackProvider) with retries and its own
    circuit breaker, so a resting first provider hands over to the backup at once."""
    from .providers import FallbackProvider  # local: providers does not import this module

    if provider is None:
        return None, []
    members = provider.providers if isinstance(provider, FallbackProvider) else [provider]
    wrapped: list[ResilientProvider] = [
        ResilientProvider(p, CircuitBreaker(f"ai:{p.name}", threshold, cooldown_s), retries) for p in members
    ]
    breakers = [w.breaker for w in wrapped]
    if isinstance(provider, FallbackProvider):
        return FallbackProvider(wrapped), breakers  # type: ignore[arg-type]
    return wrapped[0], breakers
