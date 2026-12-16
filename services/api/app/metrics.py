"""In-process counters and gauges, served as Prometheus text at GET /api/v1/metrics.

Only counts and timings are recorded: no code, no input, no addresses, no ids.
Each server instance counts its own traffic (on Vercel every function
instance has its own numbers), which is what a scraper or a dashboard expects.
"""

from __future__ import annotations

import time
from collections import defaultdict
from typing import ClassVar

Labels = tuple[tuple[str, str], ...]


def _labels(values: dict[str, str]) -> Labels:
    return tuple(sorted((k, str(v)) for k, v in values.items()))


def _escape(value: str) -> str:
    return value.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n")


class Metrics:
    HELP: ClassVar[dict[str, str]] = {
        "kairo_runs_total": "Finished runs by language and final state.",
        "kairo_run_seconds_sum": "Total time of finished runs, from queue to result.",
        "kairo_run_seconds_count": "Number of finished runs with a duration.",
        "kairo_runner_retries_total": "Runs retried because the runner was busy or unreachable.",
        "kairo_saarthi_requests_total": "Saarthi requests by action and outcome.",
        "kairo_http_requests_total": "API requests by method, route group and status class.",
    }

    def __init__(self) -> None:
        self.started = time.time()
        self._counters: dict[str, dict[Labels, float]] = defaultdict(lambda: defaultdict(float))

    def inc(self, name: str, value: float = 1.0, **labels: str) -> None:
        self._counters[name][_labels(labels)] += value

    def value(self, name: str, **labels: str) -> float:
        return self._counters.get(name, {}).get(_labels(labels), 0.0)

    def render(self, gauges: dict[str, list[tuple[dict[str, str], float]]]) -> str:
        lines: list[str] = []
        for name in sorted(self._counters):
            kind = "counter" if name.endswith(("_total", "_count", "_sum")) else "gauge"
            if name in self.HELP:
                lines.append(f"# HELP {name} {self.HELP[name]}")
            lines.append(f"# TYPE {name} {kind}")
            for labels, value in sorted(self._counters[name].items()):
                lines.append(f"{name}{_format(labels)} {value:g}")
        gauges = {"kairo_uptime_seconds": [({}, time.time() - self.started)], **gauges}
        for name, samples in gauges.items():
            lines.append(f"# TYPE {name} gauge")
            for labels, value in samples:
                lines.append(f"{name}{_format(_labels(labels))} {value:g}")
        return "\n".join(lines) + "\n"


def _format(labels: Labels) -> str:
    if not labels:
        return ""
    return "{" + ",".join(f'{k}="{_escape(v)}"' for k, v in labels) + "}"
