# CI/CD, staging and releases

## Continuous integration (`.github/workflows/ci.yml`)

Every push and pull request on GitHub runs:

| Job | What it proves |
|---|---|
| API and runner | Ruff lint; the API tests; the runner tests, including the containment corpus against real Docker |
| Sandbox (11 jobs) | Each sandbox image builds from its Dockerfile (official `ubuntu:24.04` base) and every language in it runs end to end: hello, compile and runtime errors, hostile programs, all examples |
| Web app | TypeScript check, unit tests, production build |
| Browser tests | The real stack (Vite, API, runner, Docker) driven by Playwright, with the canned test AI |
| Docker Compose smoke test | The one-command setup builds, starts and runs a C program (new) |
| Dependency audit | `npm audit` of the shipped web dependencies and `pip-audit` of the Python ones; reported, not blocking (new) |
| Swift (experimental) | Builds the Swift image and runs Swift end to end; allowed to fail |

The two new jobs were written and their commands run locally; they have not run on GitHub yet, so check the first
run's results on the repository's **Actions** tab after the next push.

Images are built from the official `ubuntu:24.04` image (Swift from the official `swift:6.1-noble`). For a graded
evaluation, pin the base image by digest (`FROM ubuntu:24.04@sha256:...`) so every build uses the same packages; the
runner already records the image ID with every run.

## Staging

Use a second, separate copy of the live setup, so changes are tried by people before students see them:

1. **Code:** every branch and pull request already gets its own Vercel *Preview* deployment URL. Treat the preview of
   a `staging` branch (or of each pull request) as the staging site.
2. **Accounts and data:** create a second Supabase project for staging, apply `supabase/migrations/` to it, and put
   its URL and publishable key in Vercel's environment variables for the *Preview* environment only (Project
   Settings, Environment Variables), so test accounts never touch real students' data.
3. **AI:** give Preview its own AI key (or the canned test provider) so testing cannot use up the live quota.
4. **Runner:** the preview uses the same runner snapshot unless you set a different `CC_VERCEL_SANDBOX_NAME` for
   Preview.

## Release steps

1. Pull request: CI green, then try the preview URL (run a program, Explain, Fix, Tests, sign in).
2. Apply any new database migration to staging first, then to production (Supabase dashboard SQL editor or
   `supabase db push`), before the code that needs it goes live.
3. Merge to `main`: Vercel deploys production.
4. If something is wrong: in Vercel, promote the previous production deployment (instant rollback), then fix forward.
   A migration that already ran stays; write migrations so the previous code still works with them.

## Database change for Delete account

`supabase/migrations/20261216090000_delete_account.sql` adds `delete_my_account()`, which the **Delete account**
button calls. It was applied to the live project (`kairo`) on 16 Dec 2026. Apply it to any other Supabase project
(staging, a fork) as well: until it is applied there, the button explains that the server is not set up for it yet
and deletes nothing. Deleting a guest account needs no database change.
