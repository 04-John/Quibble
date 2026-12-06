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

- Database: `/api/health` warns above 4 GB; keep the total under 5 GB.
- CoinGecko: the 500,000-call hackathon allowance is the binding limit; usage is in `api_calls` and `/api/health`.
