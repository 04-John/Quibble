# Collector operations

How the trade collector (SPEC 7.3) runs until the site is deployed.

## Schedule

Every tracked pool is collected every 15 minutes (owner, 5 Dec 2026: 15 minutes,
not 5, so the database can scale to zero between runs).

**GitHub Actions** (`.github/workflows/collect.yml`) runs
`scripts/collect.ts` on a `7,22,37,52 * * * *` schedule (off the quarter hour, owner 6 Dec; was `*/15`) and on demand
(workflow_dispatch). GitHub may start a scheduled run late or skip one under
load; the next pass catches up from the saved positions.

- Repository secrets (Settings, Secrets and variables, Actions):
  `COINGECKO_API_KEY` and `DATABASE_URL` (the Neon pooled connection string).
  `COLLECT_SECRET` is not needed: the workflow runs the script, not `/api/collect`.
- The repository is public, so nothing secret may reach the log. The job
  masks the database host, endpoint id, user and password with
  `::add-mask::` before any other step, and `scripts/collect.ts` passes all
  console output and uncaught errors through `src/lib/redact.ts`, which
  replaces every secret value, its parts and any `postgres://` URL.
- One run at a time (concurrency group `collector`); each run stops after
  14 minutes, and the pass itself after 10.
- Each run is logged in `collector_runs` with trigger `github-schedule` or
  `github-workflow_dispatch` (from 6 Dec 13:00 UTC; manual run #3 at 12:48 UTC
  is logged as `github-actions`).

GitHub runs scheduled workflows on a best-effort basis. Here it started the
schedule only twice in the first 15 hours (6 Dec 03:32 and 12:40 UTC), so it
cannot yet be relied on alone.

**Outside trigger: cron-job.org (owner, 8 Dec 2026).** Because GitHub's
own schedule barely fires, cron-job.org starts the workflow every 15 minutes
through GitHub's `workflow_dispatch` API. The owner creates the token and
pastes it only into cron-job.org; it is never written into the repository,
a chat or a log. Runs it starts are logged as `github-workflow_dispatch`.

*1. Create the token (GitHub).*

1. GitHub, profile picture, **Settings**, **Developer settings**,
   **Personal access tokens**, **Fine-grained tokens**, **Generate new token**.
2. Token name: `quibble collector trigger`. Resource owner: `04-John`.
3. Expiration: **Custom**, `2026-12-31`.
4. Repository access: **Only select repositories**, `04-John/Quibble`.
5. Permissions, Repository permissions: **Actions: Read and write**. Leave
   every other permission at "No access" (GitHub adds "Metadata: Read-only"
   by itself; that is expected).
6. **Generate token** and copy it. GitHub shows it once.

*2. Create the job (cron-job.org).*

1. Sign in at cron-job.org, **Cronjobs**, **Create cronjob**.
2. **Common** tab:
   - Title: `quibble collect`
   - URL: `https://api.github.com/repos/04-John/Quibble/actions/workflows/collect.yml/dispatches`
   - Execution schedule: **Custom**, minutes `7,22,37,52`, every hour, every
     day, every month, every weekday (the same off-the-quarter minutes as the
     workflow's own schedule, so a GitHub start and a cron-job.org start fall
     together and the concurrency group runs them one after the other; the
     second finds little or nothing due). Time zone does not matter for these minutes.
3. **Advanced** tab:
   - Request method: **POST**
   - Headers (one row each):
     - `Accept`: `application/vnd.github+json`
     - `Authorization`: `Bearer ` followed by the token
     - `X-GitHub-Api-Version`: `2022-11-28`
     - `Content-Type`: `application/json`
   - Request body: `{"ref":"main"}`
   - Timeout: the default is fine; GitHub answers at once.
4. **Notifications**: turn on "notify me when an execution fails" (and when
   the job is disabled after repeated failures).
5. **Create**, then use **Test run** once. A success is HTTP **204 No Content**
   (empty body). Within a minute a new `collect` run appears in the repository's
   Actions tab, started by "workflow_dispatch".

*If it fails.* 401: token wrong, expired or missing the `Bearer ` prefix.
403 or 404: the token is not limited to `04-John/Quibble` or lacks
Actions read and write (GitHub answers 404 rather than reveal the repo).
422: the body is wrong or `main` is misspelled.

*After 31 Dec* the token expires and the trigger stops (cron-job.org will
report 401). To keep the collector running, make a new token the same way and
replace the `Authorization` header.

The local cron line is removed once two cron-job.org runs have succeeded
(checked in `collector_runs`: trigger `github-workflow_dispatch` at the
minutes above).

**Pool claims.** Before a pass works a pool it claims it in
`collector_state.lease_until` for 15 minutes, renewed with every committed
window and cleared when the pool is done. Any other pass (local, GitHub or a
backfill) skips a claimed pool and counts it as "held by another pass". A pass
that dies leaves the claim to expire within 15 minutes.

**Window time limit.** A window's transaction gets 60 s plus 15 s per 1,000
trades: a busy pool's 6-hour window can hold over 13,000 trades.

**Backfills run on GitHub** (owner, 6 Dec: not over the owner's connection).
`.github/workflows/backfill.yml` is started by hand only (Actions tab, "backfill",
Run workflow). It backfills every tracked pool whose stored trades are more than
`behind_hours` old (default 2), or the addresses given in `pools`, for a
45-minute pass inside a 60-minute job, with the same secrets and redaction as
the collector. Its runs are logged with trigger `github-backfill`. Run it again
if pools are still behind; each run resumes from the saved positions.

Locally the same pass is
`scripts/collect.ts --backfill [--behind-hours 2 | --only addr1,addr2] [--concurrency n] [--budget-minutes m]`.

**Local cron** (before GitHub Actions, and only until two scheduled GitHub runs
have succeeded) runs `scripts/collect-cron.sh`:

```text
*/15 * * * * NODE=/path/to/node /path/to/repo/scripts/collect-cron.sh
```

It holds `/tmp/quibble-collect.lock` (flock), so local passes never overlap;
a pass that finds the lock taken logs "skipped" and exits. If a local and a
GitHub pass overlap, duplicates are ignored on insert, so the cost is only
calls. It depends on the PC being awake: on the night of 5 Dec it fired
nothing after 22:30 UTC while the PC slept.

A pass collects every due pool (4 at a time, at most 10 minutes), then
refreshes fee and reserve for pools whose record is over an hour old. It opens
one database connection pool, writes one transaction per pool window, and
flushes the call counter once at the end. Every database call has a 60-second
timeout and the process exits after 13 minutes whatever happens.

Logs (not committed): `logs/collector-cron.log` (one line per pass),
`logs/collector-windows.log` (every fetched range, with its overlap).

## No gaps

Every window after the first starts 120 seconds before the pool's stored
position, so consecutive ranges overlap; duplicates are ignored on insert.
`scripts/verify-coverage.ts` fetches a past range straight from the API for a
sample of pools and confirms every trade is stored.

## Scripts

| Command | What it does |
| --- | --- |
| `tsx --env-file=.env.local scripts/select-pools.ts choose` | Rebuild `src/data/tracked-pools.json` from the committed snapshot |
| `tsx --env-file=.env.local scripts/sync-pools.ts` | Write the tracked list into `pools` and `collector_state` |
| `tsx --env-file=.env.local scripts/collect.ts --backfill` | Long pass (8 pools at a time); new pools start 14 days back |
| `tsx --env-file=.env.local scripts/fee-coverage.ts` | Refresh every tracked pool and report how often the fee is empty |
| `tsx --env-file=.env.local scripts/verify-coverage.ts` | Check for missed trades |
| `tsx --env-file=.env.local scripts/propose-additions.ts` | List high-volume pools the trade ceilings left out |
| `tsx --env-file=.env.local scripts/prune-trades.ts` | Dry run of deleting trades older than 21 days. **Never run with `--yes` without the owner's go-ahead.** |

## Limits (owner, 5 Dec 2026)

- Database: `/api/health` warns above 10 GB; keep the total under 15 GB (owner, 12 Dec 2026, raised from 4 and 5 GB; these are our own thresholds, as Neon's paid plans have no storage cap). Nothing is deleted without the owner's approval.
- Storage projection (12 Dec 2026, `scripts/storage-report.ts` via `.github/workflows/db-report.yml`): 2.79 GB now, almost all of it the trades table (6.64 M trades, 417 bytes each with indexes). The collector adds about 122,000 trades (51 MB) a day, so **about 3.3 GB on 22 Dec** from collection alone. Audits add trades for untracked pools: 4.2 M of today's trades, 2.6 M of them fetched on 11 Dec for the 12 benchmark wallets (about 90 MB per heavy wallet), so each 50 newly audited heavy wallets add about 4.4 GB. Storage costs $0.35 per GB-month on Neon's Launch plan, plus $0.20 per GB-month for the 1-day restore history.
- CoinGecko: the 500,000-call hackathon allowance is the binding limit; usage is in `api_calls` and `/api/health`.
