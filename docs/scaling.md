# Scaling: many students at once

How KAIRO behaves when a whole class presses **Run** together, how to add runner machines, and how to measure it
on your own setup.

## How runs are admitted

1. The API admits a run only if it can be handled soon: at most `CC_DISPATCH_WORKERS` runs are with runners and
   `CC_MAX_QUEUE` more may wait. Beyond that it answers **503 with Retry-After** at once, and the web app tells the
   student the sandbox is busy, instead of letting everyone wait for minutes.
2. Each runner starts at most `RUNNER_WORKERS` sandboxes at once and refuses more with 503, so a machine is never
   overloaded by the API.
3. A runner that is busy or cannot be reached is asked again before the run starts (`CC_RUNNER_RETRIES`, with
   back-off); after `CC_RUNNER_BREAKER_THRESHOLD` failures in a row a circuit breaker answers "busy" for
   `CC_RUNNER_BREAKER_COOLDOWN_S` seconds instead of piling up requests. A run that has started is never run twice.

## More runner machines

Start the runner (`services/runner`, it needs Docker) on each machine with the same `RUNNER_TOKEN`, then give the API
all of them:

```bash
CC_RUNNER_URLS="http://10.0.0.11:8081,http://10.0.0.12:8081"
CC_DISPATCH_WORKERS=8          # roughly RUNNER_WORKERS x number of runners
CC_MAX_QUEUE=40
```

Each run goes to the runner with the fewest runs in flight. A runner that cannot be reached is skipped for 15 seconds;
a busy one passes the run to the next. A language is offered only if every reachable runner has its image, so a
run never lands on a machine that cannot run it. `GET /api/v1/health` shows `"runners": {"total": 2, "up": 2}`.
Keep the runners on a private network: only the API should reach them.

## Measuring it: `scripts/loadtest.py`

The script plays N students who each press Run several times, with a short pause between runs, through the same
streamed endpoint as the web app. With `--retry-busy` a student presses Run again when told the sandbox is busy.
Every run is a real compile and run, so point it only at your own KAIRO.

```bash
python scripts/loadtest.py --url http://localhost:8080 --students 20 --runs 3 --retry-busy
python scripts/loadtest.py --students 50 --runs 2 --program mixed --retry-busy --json results.json
```

`mixed` is a class at work: 70% programs that run, 20% with a compile error, 10% that crash.

### Results on a small machine (16 December 2026)

One Linux VM with **2 vCPUs and 7 GB of RAM**, Docker runner with 4 workers, API with the default limits (4
dispatch workers, queue of 20), C and Python sandbox images. End to end means from pressing Run to the final result
in the browser's stream (compile and run in fresh containers).

| Test | Runs finished | How they ended | Busy answers (pressed Run again) | p50 | p95 | Max | Runs/s |
|---|---|---|---|---|---|---|---|
| 1 student, 5 C runs | 5 of 5 | all succeeded | 0 | 0.50 s | 0.67 s | 0.69 s | 0.7 |
| 20 students x 3 C runs | 60 of 60 | all succeeded | 0 | 5.0 s | 6.0 s | 6.6 s | 3.0 |
| 50 students x 2 mixed runs | 100 of 100 | 75 succeeded, 18 compile errors, 7 crashes, as written | 31 | 5.7 s | 21.9 s | 28.6 s | 3.0 |
| same, two runners (pool), 8 dispatch workers, queue 40 | 100 of 100 | same split | 2 | 11.2 s | 16.0 s | 18.4 s | 3.6 |

What this shows, and what it does not:

- Under load nothing was lost or mixed up: every run ended with the result its program deserves, and when the
  machine was full the API said so at once (503) instead of timing out.
- About three runs per second is the ceiling of 2 vCPUs: a class of 50 pressing Run together waits up to about 20
  to 30 seconds at the back of the line. The runner pool spread the runs over both runners and cut the busy answers
  from 31 to 2, but both runners shared the same two CPUs, so it could not add much speed. More speed needs runners
  on more machines (or more cores), which these numbers do not measure.

## Not built yet

- **A shared queue (Redis) for several API instances.** Each API process keeps its own bounded queue in memory. That
  is enough for one API in front of several runners (above). Running several API processes behind a load balancer
  would need a shared queue and a shared run store.
- **Runners that start and stop by themselves** (autoscaling on Kubernetes or a cloud VM group). The pool and the
  health report are the pieces such a setup would use; the setup itself is not part of this repository.
