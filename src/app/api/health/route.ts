// GET /api/health (SPEC 11): the collector's last successful run, call usage and
// database size. Warns when the database passes 4 GB (owner, 5 Dec 2026; the
// agreed ceiling is 5 GB).
import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { callsOnDay, callsTotal, db } from "@/data/db";


const DB_WARN_BYTES = 4 * 1024 ** 3;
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
    const today = new Date().toISOString().slice(0, 10);
    const bytes = Number(size.bytes);
    const total = await callsTotal();
    const warnings: string[] = [];
    if (bytes > DB_WARN_BYTES) warnings.push(`Database is ${(bytes / 1024 ** 3).toFixed(2)} GB, over the 4 GB warning level (limit 5 GB).`);
    const lastRun = last?.finished_at ?? null;
    if (lastRun === null || now - lastRun > STALE_SECONDS) warnings.push("No successful collector run in the last 45 minutes.");
    return Response.json({
      ok: warnings.length === 0,
      warnings,
      collector: { lastSuccessfulRun: lastRun, secondsAgo: lastRun === null ? null : now - lastRun, lastRunPools: last?.pools_run ?? 0, lastRunTradesInserted: last?.trades_inserted ?? 0 },
      database: { bytes, gb: Number((bytes / 1024 ** 3).toFixed(3)), warnAtGb: 4, limitGb: 5, tradesApprox: Number(trades?.n ?? 0) },
      calls: { today: await callsOnDay(today), total, allowance: CALL_ALLOWANCE, remaining: CALL_ALLOWANCE - total },
    });
  } catch {
    return Response.json({ ok: false, error: "health_unavailable", message: "Could not read the database." }, { status: 503 });
  }
}
