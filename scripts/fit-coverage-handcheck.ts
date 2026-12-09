// Fit coverage study, part 2 (owner's request, 9 Dec 2026): the 30 hand-checked legs under
// the current 6-hour fit (SPEC 4.4) and under the proposal (not in the SPEC) to fit over 24
// hours, capped at medium, when the 6-hour window has fewer than 20 usable trades.
//
// Usable 6-hour trades: exact where the 6-hour window is saved (tests/fixtures/handcheck,
// `window-*`). Elsewhere only the 3 minutes before the swap are saved with amounts (`scan-*`),
// which gives a lower bound: a scan trade's reference needs only the 60 s before it. If that
// bound is already 20, the leg has a 6-hour fit and the proposal cannot change it.
// The 24-hour window comes from the collector's stored trades (only for tracked pools).
//
//   tsx --env-file=.env.local scripts/fit-coverage-handcheck.ts
import { format } from "node:util";
import { makeRedactor } from "../src/lib/redact";
{
  const redact = makeRedactor(process.env);
  for (const level of ["log", "info", "warn", "error"] as const) {
    const write = level === "log" || level === "info" ? process.stdout : process.stderr;
    console[level] = (...args: unknown[]) => void write.write(redact(format(...args)) + "\n");
  }
}
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { eq } from "drizzle-orm";
import { coingecko, takeCallCounts } from "../src/data/coingecko";
import { closeDb, db, recordCalls, schema } from "../src/data/db";
import { engineTradesInPool } from "../src/data/fits";
import { confidence } from "../src/engine/confidence";
import { totalCostPct } from "../src/engine/cost";
import { legGrade } from "../src/engine/grade";
import { fitImpact, fitPoints, MIN_FIT_TRADES, unexplained } from "../src/engine/impact";
import { dec } from "../src/engine/decimal";
import { fillPrice, MAX_AGE_SECONDS, type EngineTrade } from "../src/engine/reference";
import { storedTradeCosts } from "../src/engine/tradecost";
import { runHandcheck } from "../tests/engine/handcheck-harness";

const HC = "tests/fixtures/handcheck";
const spec = JSON.parse(readFileSync(`${HC}/swaps.json`, "utf8")) as { pools: Record<string, { trades: string; window?: string }>; swaps: { id: string; legs: { pool: string; trade_id: string }[] }[] };
const WIDE = 24 * 3600;

interface RawTrade { id: string; attributes: { tx_hash: string; block_number: number; block_timestamp: string; kind: "buy" | "sell"; from_token_amount: string; to_token_amount: string; volume_in_usd: string } }
const scanTrades = (pool: string): EngineTrade[] =>
  (JSON.parse(readFileSync(`${HC}/raw/${spec.pools[pool].trades}`, "utf8")) as { pages: { data: RawTrade[] }[] }).pages.flatMap((p) =>
    p.data.map((t) => {
      const a = t.attributes;
      const [baseAmount, quoteAmount] = a.kind === "buy" ? [a.to_token_amount, a.from_token_amount] : [a.from_token_amount, a.to_token_amount];
      return { id: t.id, txHash: a.tx_hash, block: a.block_number, timestamp: Math.floor(Date.parse(a.block_timestamp) / 1000), side: a.kind, baseAmount, quoteAmount, sizeUsd: a.volume_in_usd };
    }),
  );
const windowTrades = (pool: string): EngineTrade[] =>
  (JSON.parse(gunzipSync(readFileSync(`${HC}/raw/${spec.pools[pool].window!}`)).toString("utf8")) as { rows: [number, number, "buy" | "sell", string, string, string][] }).rows.map(([block, timestamp, side, from, to, sizeUsd], i) => ({
    id: `w${i}`, txHash: `w${i}`, block, timestamp, side, baseAmount: side === "buy" ? to : from, quoteAmount: side === "buy" ? from : to, sizeUsd,
  }));
const usableOf = (pts: { sizeUsd: { gt(n: number): boolean } }[]) => pts.filter((p) => p.sizeUsd.gt(0)).length;
const SIX = 6 * 3600;
const CACHE = process.env.FIT_CACHE_DIR ?? "logs/fit-coverage-cache";

/** A pool's trades in [from, to] from the API (anomalous ones dropped, as the collector does), cached on disk. */
async function fetchTrades(pool: string, from: number, to: number): Promise<EngineTrade[]> {
  mkdirSync(CACHE, { recursive: true });
  const file = `${CACHE}/${pool}-${from}-${to}.json`;
  type Row = [string, string, number, number, "buy" | "sell", string, string, string];
  let rows: Row[];
  if (existsSync(file)) rows = JSON.parse(readFileSync(file, "utf8")) as Row[];
  else {
    rows = [];
    const client = coingecko();
    let cursor: string | null = null;
    do {
      const page = await client.poolTradesRange({ pool, from, to, cursor });
      for (const t of page.trades) {
        if (t.isAnomalous) continue;
        const [base, quote] = t.kind === "buy" ? [t.toAmount, t.fromAmount] : [t.fromAmount, t.toAmount];
        rows.push([t.id, t.txHash, t.blockNumber, t.timestamp, t.kind, base.toString(), quote.toString(), t.volumeUsd.toString()]);
      }
      cursor = page.nextCursor;
    } while (cursor);
    writeFileSync(file, JSON.stringify(rows));
    await recordCalls("scripts", takeCallCounts());
    console.error(`fetched ${rows.length} trades for ${pool} ${from}-${to}`);
  }
  return rows.map(([id, txHash, block, timestamp, side, baseAmount, quoteAmount, sizeUsd]) => ({ id, txHash, block, timestamp, side, baseAmount, quoteAmount, sizeUsd }));
}

async function main() {
  const legs = runHandcheck();
  const legPools = spec.swaps.flatMap((s) => s.legs.map((l) => l.pool));
  const rows: Record<string, unknown>[] = [];
  for (const [idx, l] of legs.entries()) {
    const pool = legPools[idx];
    const scan = scanTrades(pool);
    const t = scan.find((x) => x.id === l.expected.trade_id)!;
    const swap = { block: t.block, timestamp: t.timestamp };
    const feePct = l.fee.feePct;
    const fitAt = (trades: EngineTrade[], span: number) => {
      // SPEC 4.4 fit over [T − span, T) (blocks before the swap's); the oversize rule keeps the swap's 6-hour median.
      const inWin = (x: EngineTrade) => x.block < t.block && x.timestamp >= t.timestamp - span;
      const costs = storedTradeCosts({ trades, feePct: feePct!, medianSizeUsd: l.median, select: inWin });
      const points = trades.filter((x) => costs.has(x.id)).map((x) => ({ id: x.id, sizeUsd: dec(x.sizeUsd), costPct: costs.get(x.id)! }));
      return { usable: usableOf(points), fit: fitImpact({ points, feePct: feePct! }), inWindow: trades.filter(inWin).length };
    };
    let u6: number;
    let u6Basis: string;
    let source6: EngineTrade[] | null = null;
    if (feePct === null) [u6, u6Basis] = [0, "no fee"];
    else if (spec.pools[pool].window) {
      source6 = windowTrades(pool);
      [u6, u6Basis] = [fitAt(source6, SIX).usable, "exact (6 h window saved)"];
    } else {
      // Lower bound from the 3-minute scan: only trades with their whole 60 s inside it.
      const scanStart = Math.min(...scan.map((x) => x.timestamp));
      const pts = fitPoints({ swap, feePct, trades: scan, medianSizeUsd: l.median });
      const ids = new Set(scan.filter((x) => x.timestamp >= scanStart + MAX_AGE_SECONDS).map((x) => x.id));
      u6 = pts.filter((p) => p.sizeUsd.gt(0) && ids.has(p.id)).length;
      u6Basis = "at least 20 (3-min scan)";
      if (u6 < MIN_FIT_TRADES) {
        // The scan cannot settle it: the real 6-hour window, from the API.
        source6 = await fetchTrades(pool, t.timestamp - SIX - MAX_AGE_SECONDS, t.timestamp);
        [u6, u6Basis] = [fitAt(source6, SIX).usable, "exact (6 h fetched)"];
      }
    }
    const exact = !u6Basis.startsWith("at least");

    const noFit = confidence({ reference: l.reference, fee: l.fee, impact: { source: "none", confidenceCap: "low" }, recentTrades: l.recentTrades });
    // Current: the harness's own result for impact legs; with a 6-hour fit, the bound with a fit; without one, no impact
    // (the constant-product fallback is flagged by hand: the harness knows the program of tracked pools only).
    const current = l.impact ? l.impact.confidence : u6 >= MIN_FIT_TRADES ? l.confidenceBound : noFit;
    const row: Record<string, unknown> = {
      leg: l.id, pool: l.pool, feeSource: l.fee.feeSource, reference: l.reference.kind, recentTrades: l.recentTrades,
      usable6: exact ? (u6 >= MIN_FIT_TRADES ? "20+" : u6) : "20+", basis: u6Basis,
      current: current.level, currentImpact: l.impact ? l.impact.result.source : u6 >= MIN_FIT_TRADES ? "fit" : "none",
      currentLow: current.reasons.filter((x) => x.level === "low").map((x) => x.reason),
      widened: current.level, changed: false,
    };

    if (u6 < MIN_FIT_TRADES && feePct !== null) {
      // The proposal applies: the 24 hours before the swap, from the collector if it stores the pool, else the API.
      const [pr] = await db().select({ id: schema.pools.id }).from(schema.pools).where(eq(schema.pools.address, pool));
      const wide = pr
        ? await engineTradesInPool({ poolId: pr.id, from: t.timestamp - WIDE - MAX_AGE_SECONDS, to: t.timestamp + 1 })
        : [...(await fetchTrades(pool, t.timestamp - WIDE - MAX_AGE_SECONDS, t.timestamp - SIX - MAX_AGE_SECONDS - 1)), ...(source6 ?? [])];
      const f24 = fitAt(wide, WIDE);
      row.usable6Check = fitAt(wide, SIX).usable;
      row.usable24 = f24.usable;
      row.trades24 = f24.inWindow;
      row.source24 = pr ? "collector" : "API";
      if (f24.fit) {
        const impactPct = f24.fit.k.mul(t.sizeUsd);
        const r = l.reference;
        const total = r.kind === "prior_trade" || r.kind === "prior_block_median" || r.kind === "second_candle" ? totalCostPct({ side: t.side, fill: fillPrice(t), reference: r.price }) : null;
        const conf = confidence({ reference: l.reference, fee: l.fee, impact: { source: "constant_product", confidenceCap: "medium" }, recentTrades: l.recentTrades });
        const u = total && conf.level !== "low" ? unexplained({ totalCostPct: total, feePct, impactPct, sizeUsd: t.sizeUsd }) : { pct: null, usd: null };
        row.widened = conf.level;
        row.widenedImpact = `fit 24 h, k=${f24.fit.k.toSignificantDigits(6).toString()}, ${f24.fit.trades} trades`;
        row.expectedImpactPct = { current: l.impact?.result.impactPct?.toFixed(4) ?? null, widened: impactPct.toFixed(4) };
        row.unexplainedPct = { current: l.impact?.unexplained.pct?.toFixed(4) ?? null, widened: u.pct?.toFixed(4) ?? null };
        row.grade = { current: l.impact?.grade ?? null, widened: legGrade({ unexplainedPct: u.pct, confidence: conf.level }) };
        row.widenedLow = conf.reasons.filter((x) => x.level === "low").map((x) => x.reason);
        row.changed = true;
      }
    }
    rows.push(row);
  }
  for (const r of rows) console.log(JSON.stringify(r));
  await closeDb();
}
main().catch((e) => { console.error(e); process.exit(1); });
