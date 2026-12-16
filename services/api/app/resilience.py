"""Retries with backoff, and a circuit breaker, for the runner and the AI provider.

A circuit breaker stops calling a service that keeps failing, so a student gets
a clear answer at once instead of waiting for every request to time out:

  closed     calls go through; failures in a row are counted
  open       after `threshold` failures in a row, calls fail at once for
             `cooldown_s` seconds
  half-open  after the cool-down one trial call goes through: success closes
             the circuit, failure opens it again for another cool-down

Only outages count as failures (the service was unreachable, timed out or
answered 5xx/429). A refusal that would happen again on the next call, such as
a policy violation or a bad API key, is not an outage and is not retried.
"""

from __future__ import annotations

import math
import random
import time
from collections.abc import Callable


class CircuitOpen(Exception):
    """A call was refused because the service failed too often just now."""

    def __init__(self, name: str, retry_after_s: int) -> None:
        super().__init__(f"{name} circuit is open; retry after {retry_after_s}s")
        self.name = name
        self.retry_after_s = retry_after_s


class CircuitBreaker:
    def __init__(self, name: str, threshold: int = 5, cooldown_s: float = 30.0,
                 clock: Callable[[], float] = time.monotonic) -> None:
        self.name = name
        self.threshold = max(1, threshold)
        self.cooldown_s = max(0.0, cooldown_s)
        self._clock = clock
        self._failures = 0
        self._opened_at: float | None = None
        self._trial_at: float | None = None  # when the half-open trial call began
        self.opened_total = 0  # how often the circuit has opened (for metrics)

    @property
    def state(self) -> str:
        if self._opened_at is None:
            return "closed"
        if self._clock() - self._opened_at >= self.cooldown_s:
            return "half-open"
        return "open"

    def retry_after_s(self) -> int:
        if self._opened_at is None:
            return 0
        return max(1, math.ceil(self.cooldown_s - (self._clock() - self._opened_at)))

    def before_call(self) -> None:
        """Raise CircuitOpen when a call must not go through now."""
        state = self.state
        if state == "open":
            raise CircuitOpen(self.name, self.retry_after_s())
        if state == "half-open":
            now = self._clock()
            # One trial at a time; a trial that never reported back (abandoned)
            # stops blocking others after one more cool-down.
            if self._trial_at is not None and now - self._trial_at < max(self.cooldown_s, 1.0):
                raise CircuitOpen(self.name, 1)
            self._trial_at = now

    def record_success(self) -> None:
        self._failures = 0
        self._opened_at = None
        self._trial_at = None

    def record_failure(self) -> None:
        self._trial_at = None
        if self._opened_at is not None:  # a failed half-open trial: open again
            self._opened_at = self._clock()
            return
        self._failures += 1
        if self._failures >= self.threshold:
            self._opened_at = self._clock()
            self.opened_total += 1

    def snapshot(self) -> dict:
        return {"state": self.state, "failuresInARow": self._failures,
                "retryAfterS": self.retry_after_s() if self.state == "open" else 0}


def backoff_s(attempt: int, base_s: float = 0.5, factor: float = 2.0, cap_s: float = 4.0,
              jitter: float = 0.25, rng: Callable[[], float] = random.random) -> float:
    """Delay before retry number `attempt` (1, 2, ...): exponential, capped, with jitter
    so that many clients that failed together do not all retry at the same moment."""
    delay = min(cap_s, base_s * factor ** max(0, attempt - 1))
    return delay * (1 + jitter * (2 * rng() - 1))
