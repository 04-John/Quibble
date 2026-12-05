# Collector operations

How the trade collector (SPEC 7.3) runs until the site is deployed.

## Schedule

Cron runs `scripts/collect-cron.sh` every 15 minutes for every tracked pool
(owner, 5 Dec 2026: 15 minutes, not 5, so the database can scale to zero between runs):

```text
*/15 * * * * NODE=/path/to/node /path/to/repo/scripts/collect-cron.sh
```

Each pass holds `/tmp/quibble-collect.lock` (flock), so passes never overlap;
a pass that finds the lock taken logs "skipped" and exits. A pass collects
every due pool (4 at a time, at most 10 minutes), then refreshes fee and
reserve for pools whose record is over an hour old. It opens one database
connection pool, writes one transaction per pool window, and flushes the call
counter once at the end.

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
