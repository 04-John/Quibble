// Check that the collector misses no trades: for a sample of tracked pools,
// fetch a past range straight from the API and confirm every trade in it is
// stored. Ranges should span several scheduled passes, so the overlap between
// passes is tested.
//   tsx --env-file=.env.local scripts/verify-coverage.ts [--pools 10] [--hours 2] [--end-ago 600]
import { and, eq, sql } from "drizzle-orm";
import { createClient, takeCallCounts } from "../src/data/coingecko";
import { toTradeRow } from "../src/data/collector";
import { createRateLimiter } from "../src/data/ratelimit";
import { closeDb, db, recordCalls, schema, tradesInPool } from "../src/data/db";

const num = (name: string, d: number) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? Number(process.argv[i + 1]) : d;
};

async function main() {
  const nPools = num("--pools", 10);
  const hours = num("--hours", 2);
  const endAgo = num("--end-ago", 600); // leave the newest minutes alone: the collector may not have reached them
  const client = createClient({ apiKey: process.env.COINGECKO_API_KEY!, limiter: createRateLimiter({ maxPerWindow: 60, windowMs: 60_000 }) });
  const p = schema.pools;
  const s = schema.collectorState;
  const now = Math.floor(Date.now() / 1000);
  const to = now - endAgo;
  const from = to - hours * 3600;
  const pools = await db()
    .select({ id: p.id, address: p.address, name: p.name, baseMint: p.baseMint, quoteMint: p.quoteMint })
    .from(p)
    .innerJoin(s, eq(s.poolAddress, p.address))
    .where(and(eq(p.tracked, true), sql`${s.lastTimestamp} >= ${to}`))
    .orderBy(sql`random()`)
    .limit(nPools);
  let apiTotal = 0, missingTotal = 0;
  for (const pool of pools) {
    const keys = new Set<string>();
    let cursor: string | null = null;
    do {
      const page = await client.poolTradesRange({ pool: pool.address, from, to, cursor });
      for (const t of page.trades) {
        const r = toTradeRow(t, pool);
        if (r) keys.add(`${r.timestamp}|${r.txHash}|${r.side}|${r.baseAmount.toFixed()}`);
      }
      cursor = page.nextCursor;
    } while (cursor);
    const stored = new Set((await tradesInPool({ poolId: pool.id, from, to })).map((r) => `${r.timestamp}|${r.txHash}|${r.side}|${r.baseAmount.toFixed()}`));
    const missing = [...keys].filter((k) => !stored.has(k));
    apiTotal += keys.size;
    missingTotal += missing.length;
    console.log(`${pool.name} (${pool.address.slice(0, 6)}): API ${keys.size}, stored ${stored.size}, missing ${missing.length}${missing.length ? ` e.g. ${missing.slice(0, 2).join(", ")}` : ""}`);
  }
  console.log(`range ${new Date(from * 1000).toISOString()} to ${new Date(to * 1000).toISOString()}: ${pools.length} pools, ${apiTotal} trades from the API, ${missingTotal} missing from the database`);
  await recordCalls("verify", takeCallCounts());
  await closeDb();
  if (missingTotal > 0) process.exit(2);
}
main().catch((e) => { console.error(e); process.exit(1); });
