// One scheduled pass: collect trades, then the hourly pool refresh for any pool
// whose fee and reserve are over an hour old (SPEC 7.3). Used by the local
// schedule (scripts/collect.ts) and by GET /api/collect.

import { takeCallCounts, type CoinGeckoClient } from "./coingecko";
import { runCollector, type CollectorRunResult, type PoolRunResult, type WindowLog } from "./collector";
import { recordCalls } from "./db";
import { refreshPools } from "./refresh";

export interface ScheduledPassResult extends CollectorRunResult {
  poolsRefreshed: number;
  refreshCalls: number;
}

export async function scheduledPass(a: {
  client: CoinGeckoClient;
  trigger: string;
  budgetMs: number;
  concurrency: number;
  onWindow?: (w: WindowLog) => void;
  onPool?: (r: PoolRunResult) => void;
}): Promise<ScheduledPassResult> {
  const deadline = Date.now() + a.budgetMs;
  const run = await runCollector({ client: a.client, trigger: a.trigger, budgetMs: a.budgetMs, concurrency: a.concurrency, onWindow: a.onWindow, onPool: a.onPool });
  const refreshed = await refreshPools({ client: a.client, now: Math.floor(Date.now() / 1000), maxAgeSeconds: 3600, deadline });
  const counts = takeCallCounts();
  const refreshCalls = counts.reduce((n, c) => n + c.count, 0);
  await recordCalls("collector", counts);
  return { ...run, poolsRefreshed: refreshed.length, refreshCalls };
}
