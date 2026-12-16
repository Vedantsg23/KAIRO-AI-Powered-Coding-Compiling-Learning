# Security checks, secret rotation and stronger isolation

The design and the threats are in [threat-model.md](threat-model.md). This page records what was checked in the
December 2026 review, what was changed, and how to rotate secrets and switch on gVisor.

## Review of 16 December 2026

| Area | How it was checked | Result |
|---|---|---|
| Containment of student code | The runner's corpus against real Docker (`services/runner/tests`, hostile programs: fork, memory and disk bombs, network, writes, output floods, `/proc` snooping) | All passed |
| Web dependencies shipped to browsers | `npm audit --omit=dev` | One high advisory: DOMPurify below 3.5.0 (used inside the Monaco editor). Fixed by moving the pinned override to DOMPurify 3.5.1; now 0 known vulnerabilities |
| Web build tools (not shipped) | `npm audit` | Advisories in the Vite dev server, Vitest, undici and source-map-js. Fixed with `npm audit fix` (Vite 8.4.4); now 0 |
| Python dependencies | Not scanned here (pip-audit was not available in this environment) | Added a CI job that runs `pip-audit` on every push; read its report |
| Start-up of the API container | `docker compose up` | The API crashed on start inside its container (a path lookup); fixed, with a regression test and a CI job that starts the stack and runs a program |
| New endpoints | Code review and tests | `POST /executions/{id}/cancel` only stops a run (no data); `GET /metrics` holds counts only and can require `CC_METRICS_TOKEN`; the admin endpoints do not exist without `CC_ADMIN_TOKEN` and compare tokens in constant time |
| Delete account | SQL test on PostgreSQL 16 | `delete_my_account()` runs as `SECURITY DEFINER` with an empty `search_path`, only for the signed-in user (`auth.uid()`), and is not callable by `anon`; deleting one user removed their rows by cascade and left other users intact |
| Secrets | Review | Keys stay in `.env` (git-ignored) or the host's environment; none reach the browser bundle or logs. Rotation was not possible without breaking open sessions; now it is (below) |

Not done: an outside penetration test, a custom seccomp profile, and measuring gVisor's overhead (gVisor could not
be installed in the review environment).

## Rotating secrets

**Evidence secret** (`CC_EVIDENCE_SECRET`, signs run evidence and fix tokens that browsers hand back):

1. Set the new value in `CC_EVIDENCE_SECRET` and the old one in `CC_EVIDENCE_SECRET_PREVIOUS` (comma-separated if
   there are several), then restart or redeploy the API.
2. New evidence is signed with the new secret; evidence signed with the old one still opens.
3. After 7 days (the longest evidence lives) remove `CC_EVIDENCE_SECRET_PREVIOUS`.

**Runner token** (`RUNNER_TOKEN` / `CC_RUNNER_TOKEN`, between the API and its runners):

1. On every runner set `RUNNER_TOKEN=<new>` and `RUNNER_TOKEN_PREVIOUS=<old>`, and restart it.
2. Give every API the new `CC_RUNNER_TOKEN` and restart it.
3. Remove `RUNNER_TOKEN_PREVIOUS` from the runners.

**AI keys** (`GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, ...): create the new key with the provider, replace it in the
environment, restart or redeploy, then revoke the old key with the provider. **Supabase**: the publishable key is
public by design; never put the service-role key in this app.

## Stronger isolation with gVisor

Containers share the host's kernel. gVisor (`runsc`) puts a user-space kernel between student code and the host
kernel, so a kernel exploit has to break gVisor first. It costs some speed, mostly for programs that make many system
calls. To use it on a Linux runner machine:

1. Install gVisor and register it with Docker, following gVisor's own installation guide; `/etc/docker/daemon.json`
   then lists a runtime named `runsc`. Restart Docker.
2. Start the runner with `RUNNER_DOCKER_RUNTIME=runsc`. Every compile and run container then uses it; the limits
   (no network, read-only root, non-root user, memory, CPU, processes, time) stay the same.
3. Run the containment corpus with the same setting:
   `RUNNER_DOCKER_RUNTIME=runsc pytest services/runner/tests -q`, then a load test
   ([scaling.md](scaling.md)) to see the cost in your setup.

The setting itself is tested here with Docker's own `runc` (the default runtime, so the test passes anywhere); a run
under `runsc` has not been tested yet. On Vercel, runs already use Firecracker micro-VMs, a stronger boundary than
containers.
