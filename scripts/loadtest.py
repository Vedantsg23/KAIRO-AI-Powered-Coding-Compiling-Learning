#!/usr/bin/env python3
"""Load test: many students pressing Run at the same time.

Each simulated student runs a small program several times through the same
endpoint the web app uses (POST /api/v1/executions/run, streamed), waits a
little between runs, and, like a student, presses Run again when the server
says it is busy (with --retry-busy). Every run is a real compile and run in the
sandbox, so only point this at your own KAIRO (it adds real load).

    python scripts/loadtest.py --url http://localhost:8080 --students 20 --runs 3
    python scripts/loadtest.py --students 50 --runs 2 --program mixed --retry-busy --json out.json

Reported: how each run ended, end-to-end time from pressing Run to the final
result (p50, p90, p95, max), runs refused as busy, and runs per second.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import platform
import random
import statistics
import sys
import time
from collections import Counter

import httpx

PROGRAMS = {
    "c-hello": ("c", '#include <stdio.h>\nint main(void) {\n    printf("hello\\n");\n    return 0;\n}\n'),
    "c-error": ("c", '#include <stdio.h>\nint main(void) {\n    printf("hello\\n")\n    return 0;\n}\n'),
    "c-crash": ("c", "#include <stdio.h>\nint main(void) {\n    int *p = 0;\n    return *p;\n}\n"),
    "python-hello": ("python", 'print("hello")\n'),
    "python-error": ("python", 'if True\n    print("hello")\n'),
}
# A class at work: mostly programs that run, some with a mistake.
MIXED = ["c-hello"] * 4 + ["python-hello"] * 3 + ["c-error", "python-error", "c-crash"]


def percentile(values: list[float], q: float) -> float:
    if not values:
        return float("nan")
    ordered = sorted(values)
    k = (len(ordered) - 1) * q
    lo, hi = int(k), min(int(k) + 1, len(ordered) - 1)
    return ordered[lo] + (ordered[hi] - ordered[lo]) * (k - lo)


async def one_run(http: httpx.AsyncClient, program: str, retry_busy: bool, deadline: float) -> dict:
    language, source = PROGRAMS[program]
    started = time.perf_counter()
    refusals = 0
    while True:
        try:
            async with http.stream("POST", "/api/v1/executions/run",
                                   json={"languageId": language, "source": source, "stdin": ""}) as response:
                if response.status_code == 503:
                    refusals += 1
                    wait = float(response.headers.get("Retry-After", "2"))
                    if not retry_busy or time.perf_counter() + wait > deadline:
                        return {"program": program, "outcome": "BUSY", "ms": None, "refusals": refusals}
                    await asyncio.sleep(wait + random.uniform(0, 0.5))
                    continue
                if response.status_code != 200:
                    body = (await response.aread()).decode(errors="replace")[:200]
                    return {"program": program, "outcome": f"HTTP {response.status_code}", "ms": None,
                            "refusals": refusals, "detail": body}
                last = None
                async for line in response.aiter_lines():
                    if line.strip():
                        last = json.loads(line)
                        if last.get("terminal"):
                            break
                ms = (time.perf_counter() - started) * 1000
                state = last.get("state") if last else "NO_RESULT"
                return {"program": program, "outcome": state, "ms": ms, "refusals": refusals}
        except httpx.HTTPError as exc:
            return {"program": program, "outcome": f"NETWORK {type(exc).__name__}", "ms": None, "refusals": refusals}


async def student(n: int, args: argparse.Namespace, http: httpx.AsyncClient, results: list[dict],
                  deadline: float) -> None:
    rng = random.Random(args.seed + n)
    await asyncio.sleep(rng.uniform(0, args.ramp))  # students do not all click in the same millisecond
    for _ in range(args.runs):
        program = rng.choice(MIXED) if args.program == "mixed" else args.program
        results.append(await one_run(http, program, args.retry_busy, deadline))
        await asyncio.sleep(rng.uniform(args.think / 2, args.think * 1.5))


async def main() -> dict:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--url", default="http://127.0.0.1:8080", help="KAIRO's address (default %(default)s)")
    parser.add_argument("--students", type=int, default=20)
    parser.add_argument("--runs", type=int, default=3, help="runs per student")
    parser.add_argument("--program", default="c-hello", choices=[*PROGRAMS, "mixed"])
    parser.add_argument("--think", type=float, default=1.0, help="average seconds between a student's runs")
    parser.add_argument("--ramp", type=float, default=2.0, help="students start within this many seconds")
    parser.add_argument("--retry-busy", action="store_true", help="press Run again when the server is busy")
    parser.add_argument("--timeout", type=float, default=300.0, help="give up on the whole test after this")
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--json", help="also write every run and the summary to this file")
    args = parser.parse_args()

    async with httpx.AsyncClient(base_url=args.url, trust_env=False, timeout=httpx.Timeout(120.0),
                                 limits=httpx.Limits(max_connections=args.students + 5)) as http:
        health = (await http.get("/api/v1/health")).json()
        if health.get("status") != "ok":
            print(f"warning: KAIRO reports {health.get('status')!r}; results may include failures", file=sys.stderr)
        results: list[dict] = []
        began = time.perf_counter()
        deadline = began + args.timeout
        await asyncio.wait_for(
            asyncio.gather(*(student(i, args, http, results, deadline) for i in range(args.students))),
            timeout=args.timeout + 30)
        elapsed = time.perf_counter() - began

    done = [r["ms"] for r in results if r["ms"] is not None]
    outcomes = Counter(r["outcome"] for r in results)
    summary = {
        "students": args.students, "runsPerStudent": args.runs, "program": args.program,
        "retryBusy": args.retry_busy, "runs": len(results), "outcomes": dict(outcomes),
        "busyRefusals": sum(r["refusals"] for r in results),
        "msP50": round(percentile(done, 0.50)), "msP90": round(percentile(done, 0.90)),
        "msP95": round(percentile(done, 0.95)), "msMax": round(max(done)) if done else None,
        "msMean": round(statistics.fmean(done)) if done else None,
        "seconds": round(elapsed, 1), "finishedRunsPerSecond": round(len(done) / elapsed, 2),
        "machine": f"{platform.system()} {platform.machine()}",
    }
    print(f"\n{args.students} students x {args.runs} runs ({args.program}) against {args.url}")
    print(f"  finished runs : {len(done)} of {len(results)}   outcomes: {dict(outcomes)}")
    print(f"  busy answers  : {summary['busyRefusals']} (503, the student is asked to press Run again)")
    print(f"  end to end    : p50 {summary['msP50']} ms, p90 {summary['msP90']} ms, p95 {summary['msP95']} ms, "
          f"max {summary['msMax']} ms")
    print(f"  throughput    : {summary['finishedRunsPerSecond']} finished runs/s over {summary['seconds']} s")
    return {"summary": summary, "runs": results, "json": args.json}


if __name__ == "__main__":
    report = asyncio.run(main())
    if report["json"]:
        with open(report["json"], "w", encoding="utf-8") as out:
            json.dump({"summary": report["summary"], "runs": report["runs"]}, out, indent=1)
