// One scheduled pass: collect trades, then the hourly pool refresh for any pool
// whose fee and reserve are over an hour old, then the hourly pool fits (SPEC 7.3):
// all 6 recomputed for the pools just refreshed, missing ones for the rest. Used by the local
// schedule (scripts/collect.ts) and by GET /api/collect.

import { takeCallCounts, type CoinGeckoClient } from "./coingecko";
import { runCollector, type CollectorRunResult, type PoolRunResult, type WindowLog } from "./collector";
import { recordCalls } from "./db";
import { refreshPoolFits } from "./fits";
import { refreshPools } from "./refresh";

export interface ScheduledPassResult extends CollectorRunResult {
  poolsRefreshed: number;
  refreshCalls: number;
  /** Pools whose fits were written this pass, and the rows written; null when fits were off. */
  fits: { pools: number; rows: number } | null;
}

export async function scheduledPass(a: {
  client: CoinGeckoClient;
  trigger: string;
  budgetMs: number;
  concurrency: number;
  onWindow?: (w: WindowLog) => void;
  onPool?: (r: PoolRunResult) => void;
  /** Off for the owner's local cron (slow PC, flaky uplink); on for GitHub and /api/collect. */
  fits?: boolean;
}): Promise<ScheduledPassResult> {
  const deadline = Date.now() + a.budgetMs;
  const run = await runCollector({ client: a.client, trigger: a.trigger, budgetMs: a.budgetMs, concurrency: a.concurrency, onWindow: a.onWindow, onPool: a.onPool });
  const refreshed = await refreshPools({ client: a.client, now: Math.floor(Date.now() / 1000), maxAgeSeconds: 3600, deadline });
  const counts = takeCallCounts();
  const refreshCalls = counts.reduce((n, c) => n + c.count, 0);
  await recordCalls("collector", counts);
  const fitted = a.fits === false ? null : await refreshPoolFits({ now: Math.floor(Date.now() / 1000), recompute: refreshed.map((r) => r.pool.address), deadline });
  return { ...run, poolsRefreshed: refreshed.length, refreshCalls, fits: fitted && { pools: fitted.length, rows: fitted.reduce((n, r) => n + r.hours.length, 0) } };
}
