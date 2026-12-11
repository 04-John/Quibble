// The daily execution index (SPEC 4.9 "Index rules", 7.2 index_daily), for one UTC day or a range:
//   tsx --env-file=.env.local scripts/index-daily.ts [--day YYYY-MM-DD | --from YYYY-MM-DD --to YYYY-MM-DD]
// Default: yesterday (UTC). Run from GitHub Actions (.github/workflows/index.yml): it reads a day of
// stored trades for every tracked pool (owner, 10 Dec 2026: database-heavy scripts run there, not on
// the owner's connection).
//
// For each day: first the pool_fits rows for the day's 24 hours, computed from stored trades as the
// collector computes them (the collector misses hours when a pass is skipped, and a missing row would
// leave that hour's trades out); then every collected trade in each tracked pool through the index rules
// (src/engine/indexday.ts); then the day's rows of index_daily replaced in one transaction. A pool the
// collector has not stored past the day's end is left out and named, so a day is never built from part
// of a pool's trades.
import { format } from "node:util";
import { makeRedactor } from "../src/lib/redact";

// Everything printed passes through the redactor first: GitHub Actions logs are public.
{
  const redact = makeRedactor(process.env);
  for (const level of ["log", "info", "warn", "error"] as const) {
    const write = level === "log" || level === "info" ? process.stdout : process.stderr;
    console[level] = (...args: unknown[]) => void write.write(redact(format(...args)) + "\n");
  }
  process.on("unhandledRejection", (err) => {
    console.error("unhandled rejection:", err);
    process.exit(1);
  });
}

import { and, eq, gte, lt } from "drizzle-orm";
import { storedFee } from "../src/data/audit";
import { closeDb, db, schema, withDbTimeout } from "../src/data/db";
import { engineTradesInPool, refreshPoolFits } from "../src/data/fits";
import { D } from "../src/engine/decimal";
import { indexGroups, indexTrades, type IndexHourFit } from "../src/engine/indexday";
import { MAX_AGE_SECONDS, WINDOW_SECONDS } from "../src/engine/reference";
import { tradeCostCache } from "../src/engine/tradecost";

const DAY = 86_400;
const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const dayStart = (iso: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error(`not a date: ${iso}`);
  return Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 1000;
};
const isoOf = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 10);

async function indexDay(start: number): Promise<void> {
  const end = start + DAY;
  const t0 = Date.now();
  const hours = Array.from({ length: 24 }, (_, i) => start + i * 3600);
  // 1. Fit rows for every hour of the day, from stored trades (only hours the collector has stored past).
  const fitted = await refreshPoolFits({ now: end, hours });
  const p = schema.pools;
  const s = schema.collectorState;
  const pools = await withDbTimeout("tracked pools", () =>
    db()
      .select({ id: p.id, address: p.address, dex: p.dex, name: p.name, tier: p.tier, feePct: p.feePct, feeSource: p.feeSource, feeIsLowerBound: p.feeIsLowerBound, position: s.lastTimestamp })
      .from(p)
      .innerJoin(s, eq(s.poolAddress, p.address))
      .where(eq(p.tracked, true)),
  );
  const rows: { dex: string; tier: number | null; sizeUsd: D; unexplainedPct: D }[] = [];
  const skipped: string[] = [];
  let trades = 0;
  for (const pool of pools) {
    if (pool.position === null || pool.position < end) {
      skipped.push(`${pool.name ?? pool.address} (stored to ${pool.position === null ? "none" : new Date(pool.position * 1000).toISOString()})`);
      continue;
    }
    const f = schema.poolFits;
    const fitRows = await withDbTimeout("day fits", () =>
      db().select().from(f).where(and(eq(f.poolAddress, pool.address), gte(f.hour, start), lt(f.hour, end))),
    );
    const fits = new Map<number, IndexHourFit>(fitRows.map((r) => [r.hour, { slopeK: r.slopeK === null ? null : new D(r.slopeK), medianTradeSizeUsd: r.medianTradeSizeUsd === null ? null : new D(r.medianTradeSizeUsd) }]));
    const stored = await engineTradesInPool({ poolId: pool.id, from: start - WINDOW_SECONDS - MAX_AGE_SECONDS, to: end, timeoutMs: 300_000 });
    trades += stored.filter((t) => t.timestamp >= start).length;
    const fee = storedFee({ dex: pool.dex, name: pool.name, feePct: pool.feePct, feeSource: pool.feeSource, feeIsLowerBound: pool.feeIsLowerBound });
    for (const x of indexTrades({ trades: stored, from: start, to: end, fee, fits, cache: tradeCostCache() })) rows.push({ dex: pool.dex, tier: pool.tier, sizeUsd: x.sizeUsd, unexplainedPct: x.unexplainedPct });
  }
  const groups = indexGroups(rows);
  const date = isoOf(start);
  const d = schema.indexDaily;
  await withDbTimeout("write index", () =>
    db().transaction(async (tx) => {
      await tx.delete(d).where(eq(d.date, date));
      if (groups.length) await tx.insert(d).values(groups.map((g) => ({ date, groupType: g.groupType, groupValue: g.groupValue, medianUnexplainedPct: g.medianUnexplainedPct?.toFixed() ?? null, tradeCount: g.tradeCount })));
    }),
  );
  const all = groups.find((g) => g.groupType === "all");
  console.log(
    `${date}: ${pools.length - skipped.length} pools, ${trades} trades collected, ${rows.length} in the index (medium or high), median unexplained ${all?.medianUnexplainedPct?.toFixed(4) ?? "-"}%, ${groups.length} groups; fit rows written for ${fitted.length} pools; ${Math.round((Date.now() - t0) / 1000)} s`,
  );
  if (skipped.length) console.log(`  left out (collector not past the day's end): ${skipped.join("; ")}`);
}

async function main() {
  const today = Math.floor(Date.now() / 1000 / DAY) * DAY;
  const from = arg("from") ? dayStart(arg("from")!) : arg("day") ? dayStart(arg("day")!) : today - DAY;
  const to = arg("to") ? dayStart(arg("to")!) : from;
  if (to < from || to >= today) throw new Error("the range must end before today (UTC)");
  for (let day = from; day <= to; day += DAY) await indexDay(day);
  await closeDb();
}

main().catch(async (e) => {
  console.error("index failed:", e instanceof Error ? e.message : e);
  await closeDb().catch(() => undefined);
  process.exit(1);
});

