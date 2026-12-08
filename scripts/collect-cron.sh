#!/usr/bin/env bash
# Local collector schedule (until deployment, SPEC 7.3): cron runs this every 15 minutes.
#   */15 * * * * /path/to/repo/scripts/collect-cron.sh
# flock stops two passes overlapping (a backfill holds the same lock).
set -u
cd "$(dirname "$0")/.." || exit 1
mkdir -p logs
NODE="${NODE:-$(command -v node || echo /usr/bin/node)}"
flock -n -E 75 /tmp/quibble-collect.lock "$NODE" node_modules/tsx/dist/cli.mjs --env-file=.env.local scripts/collect.ts --trigger cron --no-fits >> logs/collector-cron.log 2>&1
rc=$?
if [ "$rc" = 75 ]; then echo "$(date -u +%FT%TZ) skipped: another pass holds the lock" >> logs/collector-cron.log; fi
exit 0
