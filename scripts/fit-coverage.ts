// Fit coverage study (owner's request, 9 Dec 2026). For every stored trade in the tracked
// pools on one UTC day, the confidence (SPEC 4.6) it would get:
//   current  — expected impact from the SPEC 4.4 fit over the 6 hours before the swap;
//   widened  — the owner's proposal, not in the SPEC: when the 6-hour window has fewer than
//              20 usable trades, fit over the 24 hours before the swap instead, capped at medium.
// Everything else is the SPEC as it stands: the swap's own reference from stored trades
// (SPEC 4.2), the pool's stored fee (4.4), the 5-trade rule (4.6), the constant-product
// fallback only with a reserve saved within an hour of the swap (4.4).
//
// Exact per swap: each fit trade's reference uses the 10 × oversize rule with the audited
// swap's own 6-hour median (decided 7 Dec 2026); the widened fit keeps that 6-hour median.
// A fit needs only "20 or more usable trades", so counting stops at 20.
//
// A trade whose own reference would need a candle is reported apart: an audit would fetch
// candles (medium at best when the fee is 0.30% or less, otherwise low), which this study
// does not spend calls on. A trade whose reference block needs an RPC block order counts as
// medium at worst (the order failing gives a block median, medium; SPEC 4.2).
//
//   tsx --env-file=.env.local scripts/fit-coverage.ts [--day 2026-12-08] [--out file.json] [--publish src/data/published/fit-coverage.json]
// --publish writes the summary the Method page shows (judged share overall and by liquidity tier).
import { writeFileSync } from "node:fs";
import { format } from "node:util";
import { makeRedactor } from "../src/lib/redact";
{
  const redact = makeRedactor(process.env);
  for (const level of ["log", "info", "warn", "error"] as const) {
    const write = level === "log" || level === "info" ? process.stdout : process.stderr;
    console[level] = (...args: unknown[]) => void write.write(redact(format(...args)) + "\n");
  }
}
import { and, eq } from "drizzle-orm";
import { closeDb, db, schema } from "../src/data/db";
import { engineTradesInPool } from "../src/data/fits";
import tracked from "../src/data/tracked-pools.json";
import { confidence, RECENT_WINDOW_SECONDS, type ConfidenceInput, type ConfidenceReason } from "../src/engine/confidence";
import { D, type DecimalInput } from "../src/engine/decimal";
import { CONSTANT_PRODUCT_PROGRAMS, MIN_FIT_TRADES, RESERVE_MAX_AGE_SECONDS } from "../src/engine/impact";
import { MAX_AGE_SECONDS, OVERSIZE_FACTOR, referencePrice, WINDOW_SECONDS, type ReferenceResult } from "../src/engine/reference";

const WIDE_SECONDS = 24 * 3600;
const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

type Level = "high" | "medium" | "low";
type Rule = "current" | "widened";
interface Tally {
  trades: number;
  level: Record<Level, number>;
  /** Trades whose own reference needs a candle: not judged from stored data. */
  needsCandles: number;
  /** Of those, how many could reach medium if a second candle were found (fee ≤ 0.30%, nothing else low). */
  needsCandlesCouldBeMedium: number;
  /** Low reasons, a trade counted once under each reason it has. */
  lowReasons: Record<string, number>;
  /** Low trades whose only low reason is "no impact" (what a wider fit can change). */
  lowOnlyNoImpact: number;
  /** Low trades by their exact set of low reasons, each trade counted once. */
  lowCombos: Record<string, number>;
  impact: Record<string, number>;
}
const tally = (): Tally => ({ trades: 0, level: { high: 0, medium: 0, low: 0 }, needsCandles: 0, needsCandlesCouldBeMedium: 0, lowReasons: {}, lowOnlyNoImpact: 0, lowCombos: {}, impact: {} });

/** Sorted ascending list of decimals with insert and remove, for the sliding 6-hour median. */
class SortedDecimals {
  v: D[] = [];
  private pos(x: D, strictAfter: boolean) {
    let lo = 0;
    let hi = this.v.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      const c = this.v[m].comparedTo(x);
      if (c < 0 || (strictAfter && c === 0)) lo = m + 1;
      else hi = m;
    }
    return lo;
  }
  add(x: D) {
    this.v.splice(this.pos(x, true), 0, x);
  }
  remove(x: D) {
    const i = this.pos(x, false);
    if (i >= this.v.length || !this.v[i].eq(x)) throw new Error("remove: not present");
    this.v.splice(i, 1);
  }
  median(): D | null {
    const n = this.v.length;
    if (n === 0) return null;
    return n % 2 ? this.v[(n - 1) / 2] : this.v[n / 2 - 1].plus(this.v[n / 2]).div(2);
  }
}

async function main() {
  const day = arg("--day") ?? "2026-12-08";
  const D0 = Date.parse(`${day}T00:00:00Z`) / 1000;
  const D1 = D0 + 86_400;
  const tiers = new Map((tracked as { pools: { address: string; tier: number }[] }).pools.map((p) => [p.address, p.tier]));
  const p = schema.pools;
  const pools = await db().select({ id: p.id, address: p.address, name: p.name, dex: p.dex, program: p.program, feePct: p.feePct, feeSource: p.feeSource, feeIsLowerBound: p.feeIsLowerBound, reserveUsd: p.reserveUsd, updatedAt: p.updatedAt }).from(p).where(and(eq(p.tracked, true)));

  const totals: Record<Rule, Tally> = { current: tally(), widened: tally() };
  const byTier: Record<string, Record<Rule, Tally>> = {};
  const perPool: unknown[] = [];
  let blockOrderNeeded = 0;
  let orderViolations = 0;
  const started = Date.now();

  for (const pool of pools) {
    const t0 = Date.now();
    // Retried: the uplink to the database drops a connection now and then on a run this long.
    let read: Awaited<ReturnType<typeof engineTradesInPool>> | null = null;
    for (let attempt = 1; read === null; attempt++) {
      try {
        read = await engineTradesInPool({ poolId: pool.id, from: D0 - WIDE_SECONDS - MAX_AGE_SECONDS, to: D1, timeoutMs: 300_000 });
      } catch (e) {
        if (attempt >= 3) throw e;
        console.error(`read failed for ${pool.address} (attempt ${attempt}), retrying`);
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
    const trades = read.sort((x, y) => x.timestamp - y.timestamp || x.block - y.block);
    const n = trades.length;
    // The engine orders trades by (time, block); the windows below assume blocks never go back in that order.
    for (let i = 1; i < n; i++) if (trades[i].block < trades[i - 1].block) orderViolations++;
    const size = trades.map((t) => t.sizeUsd as D);
    // Runs of one block: bs[i] is the first index of trade i's block.
    const bs = new Array<number>(n);
    for (let i = 0; i < n; i++) bs[i] = i > 0 && trades[i].block === trades[i - 1].block ? bs[i - 1] : i;
    // Sizes of each block, sorted, for "how many trades of this block are within the limit".
    const blockSizes = new Map<number, D[]>();
    for (let i = 0; i < n; i++) {
      const arr = blockSizes.get(bs[i]) ?? [];
      arr.push(size[i]);
      blockSizes.set(bs[i], arr);
    }
    for (const arr of blockSizes.values()) arr.sort((a, b) => a.comparedTo(b));
    const countWithin = (blockStart: number, limit: D | null) => {
      const arr = blockSizes.get(blockStart)!;
      if (limit === null) return arr.length;
      let lo = 0;
      let hi = arr.length;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (arr[m].lte(limit)) lo = m + 1;
        else hi = m;
      }
      return lo;
    };

    const fee = pool.feePct === null ? null : new D(pool.feePct);
    const refCache = new Map<string, ReferenceResult>();
    /**
     * SPEC 4.2 from stored trades for trade j, with the oversize limit of the audited swap.
     * Walks back block by block within 60 s; `referencePrice` settles on the first block with
     * a normal-sized trade, so only that block is passed to it. Null: no stored reference.
     */
    const storedRef = (j: number, limit: D | null, median: D | null): { r: ReferenceResult; age: number } | null => {
      if (fee === null) return null;
      const T = trades[j].timestamp;
      for (let b = bs[j] - 1; b >= 0; b = bs[b] - 1) {
        const start = bs[b];
        if (T - trades[start].timestamp > MAX_AGE_SECONDS) {
          // Block times can differ inside a run only if the data does; check every trade.
          let anyRecent = false;
          for (let k = start; k <= b; k++) if (T - trades[k].timestamp <= MAX_AGE_SECONDS) anyRecent = true;
          if (!anyRecent) return null;
        }
        const c = countWithin(start, limit);
        if (c === 0) continue;
        const key = `${start}|${c}|${T}`;
        let r = refCache.get(key);
        if (!r) {
          r = referencePrice({ swap: { block: trades[j].block, timestamp: T }, feePct: fee, priorTrades: trades.slice(start, b + 1), medianSizeUsd: median });
          refCache.set(key, r);
        }
        if (r.kind === "need_second_candles") continue; // every trade of the block was over 60 s old
        const age = "ageSeconds" in r ? r.ageSeconds : T - trades[b].timestamp;
        return { r, age };
      }
      return null;
    };
    const costed = (j: number, limit: D | null, median: D | null) => {
      if (!size[j].gt(0)) return false;
      const s = storedRef(j, limit, median);
      return s !== null && (s.r.kind === "prior_trade" || s.r.kind === "prior_block_median");
    };
    /** Usable fit trades in [T − span, T), blocks before the swap's, up to `MIN_FIT_TRADES`. */
    const usable = (i: number, span: number, limit: D | null, median: D | null) => {
      const from = trades[i].timestamp - span;
      let count = 0;
      for (let j = bs[i] - 1; j >= 0 && trades[j].timestamp >= from; j--) {
        if (costed(j, limit, median)) count++;
        if (count >= MIN_FIT_TRADES) break;
      }
      return count;
    };

    const window6 = new SortedDecimals();
    let addUpTo = 0; // trades [lo6, addUpTo) are in window6
    let lo6 = 0;
    let lo1h = 0;
    const poolTally: Record<Rule, Tally> = { current: tally(), widened: tally() };
    const tier = String(tiers.get(pool.address) ?? "?");
    byTier[tier] ??= { current: tally(), widened: tally() };

    for (let i = 0; i < n; i++) {
      const t = trades[i];
      // Slide the 6-hour window to [T − 21600, start of t's block).
      while (addUpTo < bs[i]) window6.add(size[addUpTo++]);
      while (lo6 < addUpTo && trades[lo6].timestamp < t.timestamp - WINDOW_SECONDS) window6.remove(size[lo6++]);
      while (trades[lo1h].timestamp < t.timestamp - RECENT_WINDOW_SECONDS) lo1h++;
      if (t.timestamp < D0) continue;

      const median = window6.median();
      const limit = median === null ? null : median.mul(OVERSIZE_FACTOR);
      const recentTrades = Math.max(0, bs[i] - lo1h);
      const own = storedRef(i, limit, median);
      const u6 = fee === null ? 0 : usable(i, WINDOW_SECONDS, limit, median);
      const u24 = fee === null || u6 >= MIN_FIT_TRADES ? u6 : usable(i, WIDE_SECONDS, limit, median);
      const cpOk = !!pool.program && CONSTANT_PRODUCT_PROGRAMS.has(pool.program) && pool.reserveUsd !== null && Math.abs(pool.updatedAt - t.timestamp) < RESERVE_MAX_AGE_SECONDS;

      const feeIn: ConfidenceInput["fee"] = {
        feePct: fee as DecimalInput | null,
        confidenceCap: fee === null ? "low" : pool.feeIsLowerBound || pool.feeSource === "default" ? "medium" : null,
        feeIsLowerBound: pool.feeIsLowerBound,
      };
      let reference: ConfidenceInput["reference"];
      let candle = false;
      if (own === null) {
        candle = true;
        // Stand-in so the other conditions can be read: the leg is not judged from stored data.
        reference = { kind: "no_recent_price" };
      } else if (own.r.kind === "need_block_order") {
        blockOrderNeeded++;
        reference = { kind: "prior_block_median", ageSeconds: own.age, blockOrderFailed: true };
      } else reference = own.r as ConfidenceInput["reference"];

      for (const rule of ["current", "widened"] as const) {
        let impact: ConfidenceInput["impact"];
        let impactLabel: string;
        if (u6 >= MIN_FIT_TRADES) [impact, impactLabel] = [{ source: "fit", confidenceCap: null }, "fit 6 h"];
        else if (rule === "widened" && u24 >= MIN_FIT_TRADES) [impact, impactLabel] = [{ source: "constant_product", confidenceCap: "medium" }, "fit 24 h (medium)"];
        else if (cpOk) [impact, impactLabel] = [{ source: "constant_product", confidenceCap: "medium" }, "constant product"];
        else [impact, impactLabel] = [{ source: "none", confidenceCap: "low" }, "none"];

        const c = confidence({ reference, fee: feeIn, impact, recentTrades });
        const lows = c.reasons.filter((x) => x.level === "low").map((x) => x.reason).filter((x) => !(candle && x === "no_recent_price"));
        for (const T of [totals[rule], poolTally[rule], byTier[tier][rule]]) {
          T.trades++;
          T.impact[impactLabel] = (T.impact[impactLabel] ?? 0) + 1;
          if (candle) {
            T.needsCandles++;
            // A second candle gives medium when the fee is at most 0.30% and nothing else is low.
            if (lows.length === 0 && fee !== null && fee.lte("0.30")) T.needsCandlesCouldBeMedium++;
            T.level.low++;
            for (const r of ["needs_candle" as const, ...lows]) T.lowReasons[r] = (T.lowReasons[r] ?? 0) + 1;
            const combo = ["needs_candle", ...lows].sort().join(" + ");
            T.lowCombos[combo] = (T.lowCombos[combo] ?? 0) + 1;
            continue;
          }
          T.level[c.level]++;
          if (c.level === "low") {
            for (const r of lows) T.lowReasons[r] = (T.lowReasons[r] ?? 0) + 1;
            const combo = [...lows].sort().join(" + ");
            T.lowCombos[combo] = (T.lowCombos[combo] ?? 0) + 1;
            if (lows.length === 1 && lows[0] === ("no_impact" satisfies ConfidenceReason)) T.lowOnlyNoImpact++;
          }
        }
      }
    }
    const pc = poolTally.current;
    const pw = poolTally.widened;
    perPool.push({ address: pool.address, name: pool.name, dex: pool.dex, tier, trades: pc.trades, judgedCurrent: pc.level.high + pc.level.medium, judgedWidened: pw.level.high + pw.level.medium, seconds: (Date.now() - t0) / 1000 });
    console.log(`${pool.address} ${pool.name} trades=${pc.trades} judged ${pc.level.high + pc.level.medium} -> ${pw.level.high + pw.level.medium} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }

  const report = { day, generatedAt: new Date().toISOString(), pools: pools.length, orderViolations, blockOrderNeeded, totals, byTier, perPool, seconds: (Date.now() - started) / 1000 };
  const out = arg("--out");
  if (out) writeFileSync(out, JSON.stringify(report, null, 1));
  const publish = arg("--publish");
  if (publish) {
    const share = (t: Tally) => ({ trades: t.trades, judged: t.level.high + t.level.medium, high: t.level.high, medium: t.level.medium, judgedPct: Number((((t.level.high + t.level.medium) * 100) / t.trades).toFixed(2)) });
    writeFileSync(
      publish,
      JSON.stringify(
        {
          _meta: {
            source: "scripts/fit-coverage.ts",
            generatedAt: report.generatedAt,
            day,
            what: "Stored trades in the tracked pools on one UTC day, each judged as in SPEC 4.2 to 4.6 from stored trades only. 'adopted' is the rule in force since 9 Dec 2026 (24-hour fit when the 6-hour window has fewer than 20 usable trades, medium at most); 'sixHourOnly' is the rule before it.",
            tiers: "Liquidity tiers of the tracked pool list (src/data/tracked-pools.json), by trading volume.",
          },
          pools: pools.length,
          adopted: share(totals.widened),
          sixHourOnly: share(totals.current),
          byTier: Object.fromEntries(Object.entries(byTier).sort().map(([k, v]) => [k, { adopted: share(v.widened), sixHourOnly: share(v.current) }])),
        },
        null,
        1,
      ) + "\n",
    );
  }
  console.log(JSON.stringify({ day, orderViolations, blockOrderNeeded, totals }, null, 1));
  await closeDb();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
