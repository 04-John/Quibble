// GET /api/health (SPEC 11): the collector's last successful run, freshness per
// tier and per pool (owner, 6 Dec 2026), call usage and database size. Warns when the database passes 10 GB (owner, 12 Dec 2026, raised from 4 GB; the
// agreed ceiling is 15 GB, our own threshold: Neon's paid plans have no storage cap).
import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { callsOnDay, callsTotal, db } from "@/data/db";
import { DAILY_CALL_THRESHOLD } from "@/data/jobs";
import { rpcKind } from "@/lib/rpc-kind";
import { freshness, POOL_STALE_SECONDS, type PoolPosition, type TierNewest } from "@/lib/freshness";


const DB_WARN_BYTES = 10 * 1024 ** 3;
const CALL_ALLOWANCE = 500_000;
/** A collector scheduled every 15 minutes is stale after 45 minutes without a successful run. */
const STALE_SECONDS = 45 * 60;

export async function GET() {
  await connection(); // always live, never prerendered
  try {
    const now = Math.floor(Date.now() / 1000);
    const [last] = await db().execute<{ finished_at: number | null; pools_run: number; trades_inserted: number }>(
      sql`select finished_at, pools_run, trades_inserted from collector_runs where finished_at is not null and pools_run > 0 and errors < pools_run order by finished_at desc limit 1`,
    );
    const [size] = await db().execute<{ bytes: string }>(sql`select pg_database_size(current_database()) as bytes`);
    const [trades] = await db().execute<{ n: string }>(sql`select reltuples::bigint as n from pg_class where relname = 'trades'`);
    // Newest trade per tracked pool is a primary-key lookup (pool_id, timestamp, ...).
    const tierRows = await db().execute<{ tier: number | null; newest: number | null }>(
      sql`select p.tier, max(t.ts)::int as newest from pools p cross join lateral (select max(timestamp) as ts from trades where pool_id = p.id) t where p.tracked group by p.tier`,
    );
    const poolRows = await db().execute<{ address: string; name: string | null; tier: number | null; collected_to: number | null }>(
      sql`select p.address, p.name, p.tier, s.last_timestamp as collected_to from pools p join collector_state s on s.pool_address = p.address where p.tracked`,
    );
    const fresh = freshness({
      now,
      tiers: tierRows.map((r): TierNewest => ({ tier: r.tier, newestTrade: r.newest === null ? null : Number(r.newest) })),
      pools: poolRows.map((r): PoolPosition => ({ address: r.address, name: r.name, tier: r.tier, collectedTo: r.collected_to === null ? null : Number(r.collected_to) })),
    });
    const today = new Date().toISOString().slice(0, 10);
    const bytes = Number(size.bytes);
    const total = await callsTotal();
    const warnings: string[] = [];
    if (bytes > DB_WARN_BYTES) warnings.push(`Database is ${(bytes / 1024 ** 3).toFixed(2)} GB, over the 10 GB warning level (limit 15 GB).`);
    const lastRun = last?.finished_at ?? null;
    if (lastRun === null || now - lastRun > STALE_SECONDS) warnings.push("No successful collector run in the last 45 minutes.");
    if (fresh.warning) warnings.push(fresh.warning);
    const callsToday = await callsOnDay(today);
    if (callsToday >= DAILY_CALL_THRESHOLD) warnings.push(`${callsToday} calls today, past the ${DAILY_CALL_THRESHOLD} threshold: only saved audits are served until midnight UTC.`);
    return Response.json({
      ok: warnings.length === 0,
      warnings,
      collector: { lastSuccessfulRun: lastRun, secondsAgo: lastRun === null ? null : now - lastRun, lastRunPools: last?.pools_run ?? 0, lastRunTradesInserted: last?.trades_inserted ?? 0 },
      freshness: { newestTradeByTier: fresh.tiers, poolStaleAfterSeconds: POOL_STALE_SECONDS, stalePools: fresh.stalePools },
      database: { bytes, gb: Number((bytes / 1024 ** 3).toFixed(3)), warnAtGb: 10, limitGb: 15, tradesApprox: Number(trades?.n ?? 0) },
      /** The Solana RPC's kind only (owner, 13 Dec 2026): "public" mainnet-beta, "private", "unset". Never the URL. */
      solanaRpc: rpcKind(),
      calls: { today: callsToday, total, allowance: CALL_ALLOWANCE, remaining: CALL_ALLOWANCE - total, dailyThreshold: DAILY_CALL_THRESHOLD, savedOnly: callsToday >= DAILY_CALL_THRESHOLD },
    });
  } catch {
    return Response.json({ ok: false, error: "health_unavailable", message: "Could not read the database." }, { status: 503 });
  }
}
