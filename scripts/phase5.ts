// Phase 5 validation (SPEC 10; owner, 10 to 12 Dec 2026). Read-only on the database; about 200 CoinGecko
// calls for the candle cross-check. Run on GitHub Actions (.github/workflows/phase5.yml): the owner's
// machine cannot reach the database. Writes one JSON of results (--out) and prints a summary.
//
// Over every collected trade in the tracked pools on the given UTC days, costed as the index costs them
// (SPEC 4.9 index rules: stored references, the hour's pool_fits row; medium and high enter):
//   1. the five property checks of SPEC 10.2;
//   2. the share of trades and of audited legs at each confidence level (10.5);
//   3. the unexplained-cost distribution against the grade bands (4.7, "reset from the real distribution");
//   4. the fee convention check of 4.2 (notebooks/fee_convention_check.py's method) on every pool with an
//      exact fee and at least 50 blocks holding a small buy and a small sell; and again on isolated blocks only
//      (owner, 12 Dec 2026), where the pool's only trades are one small buy and one small sell. Rule, fixed
//      before the isolated run (12 Dec 2026, the same one the all-blocks run was read with): a pool passes when
//      the median gap after removing the fee is within 10% of the gap the fee alone explains, over at least 20
//      isolated blocks; under 20 it is inconclusive;
//   5. on a seeded sample of fee-known trades, the reference chosen with the 1-hour oversize median against
//      the 6-hour one (4.5), and the peer gap from exact total costs against fee-cancelled ratios (4.5);
// and over the latest saved audit of every wallet:
//   6. the identity fee + impact + unexplained = total for every judged leg (10.2);
//   7. the cross-check of 200 legs' prior-trade reference against the second-level candle (10.3).
//
// Usage: tsx scripts/phase5.ts --from 2026-12-05 --to 2026-12-11 --out phase5.json [--candles 200] [--sample 8]

import { writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { readFee, storedFee } from "../src/data/audit";
import { transferFeeMints } from "../src/data/transfer-fees";
import { coingecko } from "../src/data/coingecko";
import { closeDb, db, withDbTimeout } from "../src/data/db";
import { engineTradesInPool } from "../src/data/fits";
import * as schema from "../src/data/schema";
import { totalCostPct } from "../src/engine/cost";
import { D, dec, median } from "../src/engine/decimal";
import { indexTrades, nearestRank, sizeBand, type IndexHourFit, type SizeBand } from "../src/engine/indexday";
import { GRADE_BANDS, legGrade } from "../src/engine/grade";
import { UNSTAMPED_METHOD_VERSION } from "../src/engine/method-version";
import { peerVerdict } from "../src/engine/peerverdict";
import { EXTENDED_MAX_AGE_SECONDS, fillPrice, fromPriorTrades, MAX_AGE_SECONDS, medianSizeUsd, WINDOW_SECONDS, type ReferenceResult } from "../src/engine/reference";
import { tradeCostCache } from "../src/engine/tradecost";

const DAY = 86_400;
const arg = (name: string, d?: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const dayStart = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 1000;
const isoOf = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 10);
const FROM = dayStart(arg("from", "2026-12-05")!);
const TO = dayStart(arg("to", "2026-12-11")!);
// The results file: a plain .json file name, written in the working directory (never a path).
const OUT = (() => {
  const name = arg("out", "phase5.json")!;
  if (!/^[A-Za-z0-9._-]+\.json$/.test(name) || name.startsWith(".")) throw new Error("--out must be a plain .json file name");
  return join(process.cwd(), basename(name));
})();
const CANDLE_LEGS = Number(arg("candles", "200"));
const SAMPLE = Number(arg("sample", "8"));

// Seeded, so a rerun draws the same sample.
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(20261212);
const shuffle = <T>(xs: T[]) => {
  const v = [...xs];
  for (let i = v.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [v[i], v[j]] = [v[j], v[i]];
  }
  return v;
};

/** Spearman's rank correlation (average ranks for ties); ranks only, so plain numbers are enough. */
function spearman(pairs: [number, number][]): number | null {
  const n = pairs.length;
  if (n < 3) return null;
  const rank = (vals: number[]) => {
    const idx = vals.map((v, i) => [v, i] as const).sort((x, y) => x[0] - y[0]);
    const r = new Array<number>(n);
    for (let i = 0; i < n; ) {
      let j = i;
      while (j + 1 < n && idx[j + 1][0] === idx[i][0]) j++;
      for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
      i = j + 1;
    }
    return r;
  };
  const a = rank(pairs.map((p) => p[0]));
  const b = rank(pairs.map((p) => p[1]));
  const mean = (n + 1) / 2;
  let num = 0;
  let da = 0;
  let db2 = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - mean) * (b[i] - mean);
    da += (a[i] - mean) ** 2;
    db2 += (b[i] - mean) ** 2;
  }
  return da && db2 ? num / Math.sqrt(da * db2) : null;
}

const s = (x: D | null | undefined, dp = 6) => (x === null || x === undefined ? null : Number(x.toFixed(dp)));
const quantiles = (v: D[]) => ({ n: v.length, p01: s(nearestRank(v, 0.01)), p05: s(nearestRank(v, 0.05)), p25: s(nearestRank(v, 0.25)), p50: s(nearestRank(v, 0.5)), p75: s(nearestRank(v, 0.75)), p90: s(nearestRank(v, 0.9)), p95: s(nearestRank(v, 0.95)), p99: s(nearestRank(v, 0.99)) });
// The engine's own grade bands (SPEC 4.7; owner, 12 Dec 2026: the fixed bands are kept).
const countBy = (v: string[]) => v.reduce<Record<string, number>>((o, k) => ((o[k] = (o[k] ?? 0) + 1), o), {});
const gradeShares = (v: D[]) => {
  const out: Record<string, number> = {};
  for (const b of GRADE_BANDS) out[b.grade] = 0;
  for (const x of v) out[legGrade({ unexplainedPct: x, confidence: "high" })!]++;
  for (const g of Object.keys(out)) out[g] = v.length ? Number((out[g] / v.length).toFixed(6)) : 0;
  return out;
};

interface PoolAcc {
  address: string;
  /** A Token-2022 transfer fee on either token (owner, 12 Dec 2026), and the larger one in basis points. */
  transferFee: boolean;
  transferFeeBps: number;
  name: string | null;
  dex: string;
  tier: number | null;
  feePct: D | null;
  feeExact: boolean;
  collected: number;
  buys: D[];
  sells: D[];
  small: D[];
  bands: Map<SizeBand, D[]>;
  pairs: [number, number][];
  unexplained: D[];
  convRaw: D[];
  convAdj: D[];
  /** Isolated blocks (owner, 12 Dec 2026): the pool's only trades in the block are one small buy and one small sell. */
  isoRaw: D[];
  isoAdj: D[];
}

/** A reference's identity, to compare two choices. */
const refKey = (r: ReferenceResult | null) => (r === null ? "none" : r.kind === "prior_trade" ? `trade:${r.tradeId}` : r.kind === "prior_block_median" ? `block:${r.block}` : r.kind === "need_block_order" ? `order:${r.block}` : r.kind);
/** The fee-unknown rule's reference steps (4.5): a prior trade within 60 s, else within 5 minutes. */
const priorRef = (a: Parameters<typeof fromPriorTrades>[0]) => fromPriorTrades(a, MAX_AGE_SECONDS) ?? fromPriorTrades(a, EXTENDED_MAX_AGE_SECONDS);

async function main() {
  const t0 = Date.now();
  const p = schema.pools;
  const c = schema.collectorState;
  const pools = await withDbTimeout("tracked pools", () =>
    db()
      .select({ id: p.id, address: p.address, dex: p.dex, name: p.name, tier: p.tier, baseMint: p.baseMint, quoteMint: p.quoteMint, feePct: p.feePct, feeSource: p.feeSource, feeIsLowerBound: p.feeIsLowerBound, position: c.lastTimestamp })
      .from(p)
      .innerJoin(c, eq(c.poolAddress, p.address))
      .where(eq(p.tracked, true)),
  );
  const withTransferFee = await transferFeeMints();
  const acc = new Map<string, PoolAcc>();
  const levels = { high: 0, medium: 0, low: 0 };
  const allUnexplained: D[] = [];
  const medians = { trades: 0, match: 0, bothPriced: 0, costDiffs: [] as D[], kinds: {} as Record<string, number> };
  const feeCancel = { verdicts: 0, bandAgree: 0, maxAbsDiff: new D(0), diffs: [] as D[], noVerdict: 0 };

  for (let start = FROM; start <= TO; start += DAY) {
    const end = start + DAY;
    let dayTrades = 0;
    for (const pool of pools) {
      if (pool.position === null || pool.position < end) continue;
      const row = { dex: pool.dex, name: pool.name, feePct: pool.feePct, feeSource: pool.feeSource, feeIsLowerBound: pool.feeIsLowerBound };
      const transferFeeBps = Math.max(withTransferFee.get(pool.baseMint) ?? 0, withTransferFee.get(pool.quoteMint) ?? 0);
      const transferFee = transferFeeBps > 0;
      // Judged with the fee unverified when a token carries a transfer fee (owner, 12 Dec 2026); the fee
      // convention check tests the pool fee as read, with the transfer fee shown beside it.
      const fee = storedFee(row, transferFee);
      const read = readFee(row);
      const a: PoolAcc =
        acc.get(pool.address) ??
        ({ address: pool.address, name: pool.name, dex: pool.dex, tier: pool.tier, transferFee, transferFeeBps, feePct: read.feePct, feeExact: read.feePct !== null && !read.feeIsLowerBound && read.confidenceCap === null, collected: 0, buys: [], sells: [], small: [], bands: new Map(), pairs: [], unexplained: [], convRaw: [], convAdj: [], isoRaw: [], isoAdj: [] });
      acc.set(pool.address, a);
      const f = schema.poolFits;
      const fitRows = await withDbTimeout("day fits", () => db().select().from(f).where(and(eq(f.poolAddress, pool.address), gte(f.hour, start), lt(f.hour, end))));
      const fits = new Map<number, IndexHourFit>(fitRows.map((r) => [r.hour, { slopeK: r.slopeK === null ? null : new D(r.slopeK), medianTradeSizeUsd: r.medianTradeSizeUsd === null ? null : new D(r.medianTradeSizeUsd) }]));
      // The 6-hour look-back and rule 2b's 5 minutes before the day; the 2-hour peer window after it.
      const loadFrom = start - WINDOW_SECONDS - EXTENDED_MAX_AGE_SECONDS;
      const stored = await engineTradesInPool({ poolId: pool.id, from: loadFrom, to: end + 2 * 3600 + MAX_AGE_SECONDS, timeoutMs: 300_000 });
      const day = stored.filter((t) => t.timestamp >= start && t.timestamp < end);
      dayTrades += day.length;
      a.collected += day.length;
      const byId = new Map(stored.map((t) => [t.id, t]));
      const judged = indexTrades({ trades: stored, from: start, to: end, fee, fits, cache: tradeCostCache() });
      levels.low += day.length - judged.length;
      for (const j of judged) {
        levels[j.level]++;
        const t = byId.get(j.id)!;
        (t.side === "buy" ? a.buys : a.sells).push(j.totalPct);
        if (j.sizeUsd.lt(100)) a.small.push(j.totalPct);
        const band = sizeBand(j.sizeUsd);
        const list = a.bands.get(band) ?? [];
        list.push(j.totalPct);
        a.bands.set(band, list);
        a.pairs.push([j.sizeUsd.toNumber(), j.totalPct.toNumber()]);
        a.unexplained.push(j.unexplainedPct);
        allUnexplained.push(j.unexplainedPct);
      }

      // Fee convention (4.2): small trades (at or under the pool-day median size), blocks with both sides.
      if (a.feeExact && day.length > 0) {
        const f1 = a.feePct!.div(100);
        const med = median(day.map((t) => t.sizeUsd))!;
        const blocks = new Map<number, { buy: D[]; sell: D[] }>();
        const inBlock = new Map<number, number>();
        for (const t of day) inBlock.set(t.block, (inBlock.get(t.block) ?? 0) + 1);
        for (const t of day) {
          if (dec(t.sizeUsd).gt(med)) continue;
          const b = blocks.get(t.block) ?? { buy: [], sell: [] };
          b[t.side].push(fillPrice(t));
          blocks.set(t.block, b);
        }
        for (const [block, b] of blocks) {
          if (!b.buy.length || !b.sell.length) continue;
          const buy = median(b.buy)!;
          const sell = median(b.sell)!;
          const raw = buy.div(sell).minus(1).mul(100);
          const adj = buy.mul(new D(1).minus(f1)).div(sell.div(new D(1).minus(f1))).minus(1).mul(100);
          a.convRaw.push(raw);
          a.convAdj.push(adj);
          // No other trade in the pool's block can move the price between the two.
          if (inBlock.get(block) === 2 && b.buy.length === 1 && b.sell.length === 1) {
            a.isoRaw.push(raw);
            a.isoAdj.push(adj);
          }
        }
      }

      // Sample checks on fee-known trades: 1-hour against 6-hour oversize median, and the fee cancelling.
      if (fee.feePct !== null && judged.length > 0) {
        const cacheKnown = tradeCostCache();
        const cacheRaw = tradeCostCache();
        for (const j of shuffle(judged).slice(0, SAMPLE)) {
          const t = byId.get(j.id)!;
          const swap = { block: t.block, timestamp: t.timestamp };
          const med6 = medianSizeUsd({ swap, trades: stored });
          const med1 = medianSizeUsd({ swap, trades: stored, windowSeconds: 3600 });
          const base = { swap, feePct: fee.feePct, priorTrades: stored };
          const r6 = priorRef({ ...base, medianSizeUsd: med6 });
          const r1 = priorRef({ ...base, medianSizeUsd: med1 });
          medians.trades++;
          const k6 = refKey(r6);
          medians.kinds[r6?.kind ?? "none"] = (medians.kinds[r6?.kind ?? "none"] ?? 0) + 1;
          if (k6 === refKey(r1)) medians.match++;
          else if (r6 && r1 && "price" in r6 && "price" in r1) {
            medians.bothPriced++;
            const fill = fillPrice(t);
            medians.costDiffs.push(totalCostPct({ side: t.side, fill, reference: r1.price }).minus(totalCostPct({ side: t.side, fill, reference: r6.price })).abs());
          }
          // The same reference trade with the fee known (exact total costs) and with fee 0 (raw fills).
          if (!r6 || !("price" in r6)) continue;
          const raw = priorRef({ ...base, feePct: "0", medianSizeUsd: med6 });
          if (!raw || refKey(raw) !== k6) continue;
          const common = { swap: { id: t.id, side: t.side, timestamp: t.timestamp, block: t.block, sizeUsd: t.sizeUsd, fill: fillPrice(t) }, trades: stored, medianSizeUsd: med6, tradesFrom: loadFrom, tradesTo: undefined, feeMayVary: false };
          const vA = peerVerdict({ ...common, reference: r6, feePct: fee.feePct, cache: cacheKnown });
          const vB = peerVerdict({ ...common, reference: raw, feePct: null, cache: cacheRaw });
          if (vA.kind !== "done" || vB.kind !== "done" || !vA.verdict || !vB.verdict) {
            feeCancel.noVerdict++;
            continue;
          }
          feeCancel.verdicts++;
          const d = vA.verdict.gapPct.minus(vB.verdict.gapPct).abs();
          feeCancel.diffs.push(d);
          if (d.gt(feeCancel.maxAbsDiff)) feeCancel.maxAbsDiff = d;
          if (vA.verdict.band === vB.verdict.band) feeCancel.bandAgree++;
        }
      }
    }
    console.log(`${isoOf(start)}: ${dayTrades} trades; ${Math.round((Date.now() - t0) / 1000)} s`);
  }

  // Saved audits: the latest per wallet.
  const audits = await withDbTimeout("latest audits", () =>
    db().execute<{ wallet: string; created_at: number; legs: unknown; method_version: number | null }>(
      sql`select distinct on (wallet) wallet, created_at, legs, (summary->>'methodVersion')::int as method_version from audits order by wallet, created_at desc`,
    ),
  );
  type Leg = { txHash: string; order: number; timestamp: number; poolAddress: string; poolName: string | null; dex: string; side: "buy" | "sell"; reference: { price: number; source: string; ageSeconds: number } | null; totalCostPct: number | null; feePct: number | null; expectedImpactPct: number | null; unexplainedPct: number | null; confidence: "high" | "medium" | "low"; confidenceReasons: string[]; peerVerdict?: { band: "cheaper" | "in_line" | "costlier" } | null };
  const legs: (Leg & { wallet: string })[] = [];
  for (const a of audits) for (const l of a.legs as Leg[]) legs.push({ ...l, wallet: a.wallet });
  const legLevels = { high: 0, medium: 0, low: 0 };
  // Owner, 12 Dec 2026: low ("Not judged") legs that still got a peer verdict (SPEC 4.5, "Judged against
  // peers"), by band, and how often each reason makes a leg low.
  const lowPeer = { legs: 0, cheaper: 0, in_line: 0, costlier: 0 };
  const lowReasons: Record<string, number> = {};
  let identityLegs = 0;
  let maxResidual = new D(0);
  const legUnexplained: D[] = [];
  for (const l of legs) {
    legLevels[l.confidence]++;
    if (l.confidence === "low") {
      for (const reason of new Set(l.confidenceReasons)) lowReasons[reason] = (lowReasons[reason] ?? 0) + 1;
      if (l.peerVerdict) {
        lowPeer.legs++;
        lowPeer[l.peerVerdict.band]++;
      }
    }
    if (l.unexplainedPct === null || l.totalCostPct === null || l.feePct === null || l.expectedImpactPct === null) continue;
    identityLegs++;
    const r = dec(String(l.totalCostPct)).minus(String(l.feePct)).minus(String(l.expectedImpactPct)).minus(String(l.unexplainedPct)).abs();
    if (r.gt(maxResidual)) maxResidual = r;
    if (l.confidence !== "low") legUnexplained.push(dec(String(l.unexplainedPct)));
  }

  // 10.3: prior-trade reference against the 1-second candle that ended before T, 200 legs, at most 10 a pool.
  const candidates = shuffle(legs.filter((l) => l.reference && (l.reference.source === "prior_trade" || l.reference.source === "prior_block_median")));
  const perPool = new Map<string, number>();
  const picked: typeof candidates = [];
  for (const l of candidates) {
    if (picked.length >= CANDLE_LEGS) break;
    if ((perPool.get(l.poolAddress) ?? 0) >= 10) continue;
    perPool.set(l.poolAddress, (perPool.get(l.poolAddress) ?? 0) + 1);
    picked.push(l);
  }
  const cross = { legs: picked.length, withCandle: 0, agree: 0, noCandle: 0, failed: 0, diffs: [] as D[], byPool: new Map<string, { name: string | null; dex: string; fee: number | null; n: number; agree: number }>() };
  for (const l of picked) {
    try {
      const list = await coingecko().poolOhlcv({ pool: l.poolAddress, timeframe: "second", beforeTimestamp: l.timestamp - 1, limit: 5 });
      const T = l.timestamp;
      const candle = list.filter((x) => x.t + 1 <= T && T - x.t <= MAX_AGE_SECONDS).sort((x, y) => y.t - x.t)[0];
      if (!candle) {
        cross.noCandle++;
        continue;
      }
      cross.withCandle++;
      const diff = dec(String(l.reference!.price)).div(dec(candle.close)).minus(1).abs().mul(100);
      cross.diffs.push(diff);
      const ok = diff.lte("0.1");
      if (ok) cross.agree++;
      const b = cross.byPool.get(l.poolAddress) ?? { name: l.poolName, dex: l.dex, fee: l.feePct, n: 0, agree: 0 };
      b.n++;
      if (ok) b.agree++;
      cross.byPool.set(l.poolAddress, b);
    } catch {
      cross.failed++;
    }
  }

  // Per-pool results.
  const poolRows = [...acc.values()]
    .filter((a) => a.collected > 0)
    .map((a) => {
      const mBuy = median(a.buys);
      const mSell = median(a.sells);
      const mSmall = median(a.small);
      const bandMedians = (["lt100", "100to1k", "1kto10k", "gte10k"] as SizeBand[]).map((b) => ({ band: b, n: a.bands.get(b)?.length ?? 0, median: (a.bands.get(b)?.length ?? 0) >= 20 ? s(median(a.bands.get(b)!)) : null }));
      const shown = bandMedians.filter((b) => b.median !== null).map((b) => b.median!);
      return {
        pool: a.address,
        name: a.name,
        dex: a.dex,
        tier: a.tier,
        transferFee: a.transferFee,
        transferFeeBps: a.transferFeeBps,
        feePct: s(a.feePct),
        feeExact: a.feeExact,
        collected: a.collected,
        judged: a.unexplained.length,
        medianSmallTotal: s(mSmall),
        smallTrades: a.small.length,
        smallMinusFee: mSmall && a.feePct ? s(mSmall.minus(a.feePct)) : null,
        medianUnexplained: s(median(a.unexplained), 8),
        spearmanSizeCost: a.pairs.length >= 100 ? Number(spearman(a.pairs)!.toFixed(4)) : null,
        bandMedians,
        bandsRise: shown.length >= 2 ? shown.every((x, i) => i === 0 || x >= shown[i - 1]) : null,
        medianBuy: s(mBuy),
        medianSell: s(mSell),
        buys: a.buys.length,
        sells: a.sells.length,
        buySellGap: mBuy && mSell ? s(mBuy.minus(mSell)) : null,
        convention: a.convRaw.length
          ? {
              blocks: a.convRaw.length,
              medianRawGap: s(median(a.convRaw)),
              expectedFromFee: a.feePct ? s(new D(1).div(new D(1).minus(a.feePct.div(100)).pow(2)).minus(1).mul(100)) : null,
              medianAfterFee: s(median(a.convAdj)),
              isolatedBlocks: a.isoRaw.length,
              isolatedRawGap: s(median(a.isoRaw)),
              isolatedAfterFee: s(median(a.isoAdj)),
            }
          : null,
      };
    });

  const result = {
    computedAt: new Date().toISOString(),
    days: { from: isoOf(FROM), to: isoOf(TO) },
    trades: { collected: levels.high + levels.medium + levels.low, levels },
    auditedLegs: { wallets: audits.length, legs: legs.length, levels: legLevels, lowWithPeerVerdict: lowPeer, lowReasons, methodVersions: countBy(audits.map((x) => String(x.method_version ?? UNSTAMPED_METHOD_VERSION))) },
    identity: { legs: identityLegs, maxResidualPct: maxResidual.toString() },
    overallMedianUnexplainedPct: s(median(allUnexplained), 8),
    gradeStudy: { indexTrades: { quantiles: quantiles(allUnexplained), shares: gradeShares(allUnexplained) }, auditedLegs: { quantiles: quantiles(legUnexplained), shares: gradeShares(legUnexplained) } },
    medianWindow: { sampled: medians.trades, sameReference: medians.match, differentBothPriced: medians.bothPriced, referenceKinds: medians.kinds, costDiffPct: quantiles(medians.costDiffs) },
    feeCancel: { verdicts: feeCancel.verdicts, sameBand: feeCancel.bandAgree, noVerdict: feeCancel.noVerdict, maxAbsGapDiffPct: feeCancel.maxAbsDiff.toString(), gapDiffPct: quantiles(feeCancel.diffs) },
    crossCheck: { legs: cross.legs, withCandle: cross.withCandle, agreeWithin01: cross.agree, noCandle: cross.noCandle, failed: cross.failed, diffPct: quantiles(cross.diffs), byPool: [...cross.byPool.entries()].map(([pool, b]) => ({ pool, ...b })) },
    pools: poolRows,
  };
  writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify({ ...result, pools: `${poolRows.length} pools`, crossCheck: { ...result.crossCheck, byPool: `${result.crossCheck.byPool.length} pools` } }, null, 1));
  console.log(`done in ${Math.round((Date.now() - t0) / 1000)} s`);
  await closeDb();
}

main().catch((e) => {
  const cause = e instanceof Error && e.cause instanceof Error ? e.cause.message : "";
  console.error(e instanceof Error ? (e.stack ?? e.message).slice(0, 1200) : e, cause.slice(0, 300));
  process.exit(1);
});
