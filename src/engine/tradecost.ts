// The total cost of stored trades against references found among stored trades
// alone, shared by the impact fit (SPEC 4.4) and the peer group (SPEC 4.5), as
// decided on 7 Dec 2026: a trade whose reference would need a candle or an RPC
// block lookup gets no cost. Percent units.

import { totalCostPct } from "./cost";
import { dec, type D, type DecimalInput } from "./decimal";
import { fillPrice, MAX_AGE_SECONDS, OVERSIZE_FACTOR, referencePrice, type EngineTrade, type Side } from "./reference";

/**
 * SPEC 4.4 and 4.5: for each selected trade, its total cost (SPEC 4.3) against
 * its own reference (SPEC 4.2), taken from the trades passed in: a prior trade,
 * or a block median within 0.05%. `medianSizeUsd` is the audited swap's 6-hour
 * median, used for every trade's oversize rule. Trades without such a
 * reference are absent from the result.
 */
/**
 * Work shared by every leg audited in one pool (owner, 10 Dec 2026). A stored trade's cost is
 * fixed by the trade, the fee, its reference block's trades and which of them are oversized, so a
 * cost is reused only when all four are the same: never a different figure from an uncached call.
 * Create one per pool and audit; it holds no clock and does no I/O.
 */
export interface TradeCostCache {
  /** Keyed by fee, trade id and the reference block's trades with their oversize flags; null for "no stored reference". */
  costs: Map<string, CostWithSide | null>;
  fills: WeakMap<EngineTrade, D>;
  sizes: WeakMap<EngineTrade, D>;
  /** A cached cost's fit slope (SPEC 4.4), with the fee it was taken against. */
  slopes: WeakMap<D, { fee: string; slope: D }>;
  hits: number;
  misses: number;
}

/** An empty `TradeCostCache`. */
export function tradeCostCache(): TradeCostCache {
  return { costs: new Map(), fills: new WeakMap(), sizes: new WeakMap(), slopes: new WeakMap(), hits: 0, misses: 0 };
}

/** A stored trade's total cost and its reference trade's side (null for a block of both sides), for the peer verdict (SPEC 4.5). */
export interface CostWithSide {
  cost: D;
  refSide: Side | null;
  /** The reference's age in seconds (SPEC 4.2), for confidence (4.6) in the index (4.9). */
  ageSeconds: number;
}

/** As `storedTradeCostsWithSide`, the costs alone (the same objects, so a cost's cached fit slope still matches). */
export function storedTradeCosts(a: Parameters<typeof storedTradeCostsWithSide>[0]): Map<string, D> {
  const out = new Map<string, D>();
  for (const [id, v] of storedTradeCostsWithSide(a)) out.set(id, v.cost);
  return out;
}

/** The side of a stored reference's trade: a prior trade's; a block median's trades' common side, else null. */
function refSideOf(r: Extract<ReturnType<typeof referencePrice>, { kind: "prior_trade" | "prior_block_median" }>, candidates: EngineTrade[]): Side | null {
  if (r.kind === "prior_trade") return r.priorSide;
  const sides = new Set(candidates.filter((c) => r.tradeIds.includes(c.id)).map((c) => c.side));
  return sides.size === 1 ? [...sides][0] : null;
}

/**
 * SPEC 4.4 and 4.5: for each selected trade, its total cost (SPEC 4.3) against its own reference
 * (SPEC 4.2), and that reference trade's side, taken from the trades passed in.
 */
export function storedTradeCostsWithSide(a: {
  trades: EngineTrade[];
  feePct: DecimalInput;
  medianSizeUsd: DecimalInput | null;
  select: (t: EngineTrade) => boolean;
  /** Optional: shared across the legs of one pool; changes no figure. One `feeOf` per cache. */
  cache?: TradeCostCache;
  /** Optional: each trade's own fee (PumpSwap tiers, SPEC 4.4); a reference removes its own trade's fee. */
  feeOf?: (t: EngineTrade) => DecimalInput;
}): Map<string, CostWithSide> {
  const sorted = [...a.trades].sort((x, y) => x.timestamp - y.timestamp || x.block - y.block);
  // Each trade's size is compared with the oversize limit once, not once per later trade it could price.
  const limit = a.medianSizeUsd === null ? null : dec(a.medianSizeUsd).mul(OVERSIZE_FACTOR);
  const sizes = a.cache?.sizes ?? new WeakMap<EngineTrade, D>();
  const sizeOf = (t: EngineTrade) => {
    let v = sizes.get(t);
    if (v === undefined) sizes.set(t, (v = dec(t.sizeUsd)));
    return v;
  };
  const normal = sorted.map((t) => limit === null || sizeOf(t).lte(limit));
  // Each fill price is worked out once, whether the trade is being costed or pricing another.
  const fills = a.cache?.fills ?? new WeakMap<EngineTrade, D>();
  const fillOf = (t: EngineTrade) => {
    let f = fills.get(t);
    if (f === undefined) fills.set(t, (f = fillPrice(t)));
    return f;
  };
  // With fees per trade the reference trades' fees are fixed by their own ids, which the key holds.
  const fee = a.cache ? (a.feeOf ? "per-trade" : dec(a.feePct).toString()) : "";
  const out = new Map<string, CostWithSide>();
  let lo = 0;
  for (const t of sorted) {
    if (!a.select(t)) continue;
    // Only trades up to 60 s before t can be its reference.
    while (sorted[lo].timestamp < t.timestamp - MAX_AGE_SECONDS) lo++;
    // `referencePrice` walks back from the nearest earlier block and settles on the first
    // block holding a normal-sized trade, so only that block's trades are passed: the
    // result is the same, without re-reading every trade of the last 60 s.
    let block = -1;
    for (let j = lo; j < sorted.length && sorted[j].timestamp <= t.timestamp; j++) if (normal[j] && sorted[j].block < t.block && sorted[j].block > block) block = sorted[j].block;
    if (block < 0) continue;
    const candidates: EngineTrade[] = [];
    let key = a.cache ? `${fee}|${t.id}` : "";
    for (let j = lo; j < sorted.length && sorted[j].timestamp <= t.timestamp; j++) {
      if (sorted[j].block !== block) continue;
      candidates.push(sorted[j]);
      if (a.cache) key += `|${sorted[j].id}${normal[j] ? "" : "!"}`;
    }
    if (a.cache) {
      const hit = a.cache.costs.get(key);
      if (hit !== undefined || a.cache.costs.has(key)) {
        a.cache.hits++;
        if (hit) out.set(t.id, hit);
        continue;
      }
      a.cache.misses++;
    }
    const r = referencePrice({ swap: { block: t.block, timestamp: t.timestamp }, feePct: a.feePct, feeOf: a.feeOf, priorTrades: candidates, medianSizeUsd: a.medianSizeUsd, fillOf });
    const cost = r.kind === "prior_trade" || r.kind === "prior_block_median" ? { cost: totalCostPct({ side: t.side, fill: fillOf(t), reference: r.price }), refSide: refSideOf(r, candidates), ageSeconds: r.ageSeconds } : null;
    a.cache?.costs.set(key, cost);
    if (cost) out.set(t.id, cost);
  }
  return out;
}
