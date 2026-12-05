// How often is pool_fee_percentage empty across the tracked pools? (BUILD_CHECKLIST Phase 2, SPEC 13)
// Refreshes every tracked pool once and writes data/pool-selection/fee-coverage.json.
//   tsx --env-file=.env.local scripts/fee-coverage.ts
import { writeFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { createClient, takeCallCounts } from "../src/data/coingecko";
import { createRateLimiter } from "../src/data/ratelimit";
import { closeDb, db, recordCalls, schema } from "../src/data/db";
import { feeFromName, refreshPools } from "../src/data/refresh";

async function main() {
  // Slow limiter: this runs beside the collector, which has its own.
  const client = createClient({ apiKey: process.env.COINGECKO_API_KEY!, limiter: createRateLimiter({ maxPerWindow: 60, windowMs: 60_000 }) });
  const tracked = (await db().select({ address: schema.pools.address }).from(schema.pools).where(eq(schema.pools.tracked, true))).map((r) => r.address);
  const now = Math.floor(Date.now() / 1000);
  const results = await refreshPools({ client, addresses: tracked, now });
  await recordCalls("fee-coverage", takeCallCounts());
  const rows = results.map(({ pool, feeSource }) => ({
    address: pool.address,
    name: pool.name,
    dex: pool.dex,
    pool_fee_percentage: pool.feePct?.toFixed() ?? null,
    fee_in_name: feeFromName(pool.name),
    fee_source: feeSource,
    tx24h: pool.txCount24h,
    unique_traders24h: pool.uniqueTraders24h,
    trades_per_trader: pool.txCount24h && pool.uniqueTraders24h ? Number((pool.txCount24h / pool.uniqueTraders24h).toFixed(2)) : null,
  }));
  const byDex: Record<string, { pools: number; feeEmpty: number; feeInName: number }> = {};
  for (const r of rows) {
    const d = (byDex[r.dex] ??= { pools: 0, feeEmpty: 0, feeInName: 0 });
    d.pools++;
    if (r.pool_fee_percentage === null) d.feeEmpty++;
    if (r.fee_in_name) d.feeInName++;
  }
  const summary = {
    pools_refreshed: rows.length,
    of_tracked: tracked.length,
    fee_empty: rows.filter((r) => r.pool_fee_percentage === null).length,
    fee_empty_but_in_name: rows.filter((r) => r.pool_fee_percentage === null && r.fee_in_name).length,
    no_fee_from_record_or_name: rows.filter((r) => r.fee_source === "none").length,
    by_dex: byDex,
  };
  writeFileSync("data/pool-selection/fee-coverage.json", JSON.stringify({ _meta: { fetched_at: new Date(now * 1000).toISOString(), note: "From /networks/solana/pools/{address} for every tracked pool. Real data." }, summary, pools: rows }, null, 1) + "\n");
  console.log(JSON.stringify(summary, null, 1));
  await closeDb();
}
main().catch((e) => { console.error(e); process.exit(1); });
