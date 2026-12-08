// The total cost of stored trades against references found among stored trades
// alone, shared by the impact fit (SPEC 4.4) and the peer group (SPEC 4.5), as
// decided on 7 Dec 2026: a trade whose reference would need a candle or an RPC
// block lookup gets no cost. Percent units.

import { totalCostPct } from "./cost";
import { dec, type D, type DecimalInput } from "./decimal";
import { fillPrice, MAX_AGE_SECONDS, OVERSIZE_FACTOR, referencePrice, type EngineTrade } from "./reference";

/**
 * SPEC 4.4 and 4.5: for each selected trade, its total cost (SPEC 4.3) against
 * its own reference (SPEC 4.2), taken from the trades passed in: a prior trade,
 * or a block median within 0.05%. `medianSizeUsd` is the audited swap's 6-hour
 * median, used for every trade's oversize rule. Trades without such a
 * reference are absent from the result.
 */
export function storedTradeCosts(a: {
  trades: EngineTrade[];
  feePct: DecimalInput;
  medianSizeUsd: DecimalInput | null;
  select: (t: EngineTrade) => boolean;
}): Map<string, D> {
  const sorted = [...a.trades].sort((x, y) => x.timestamp - y.timestamp || x.block - y.block);
  // Each trade's size is compared with the oversize limit once, not once per later trade it could price.
  const limit = a.medianSizeUsd === null ? null : dec(a.medianSizeUsd).mul(OVERSIZE_FACTOR);
  const normal = sorted.map((t) => limit === null || dec(t.sizeUsd).lte(limit));
  // Each fill price is worked out once, whether the trade is being costed or pricing another.
  const fills = new Map<EngineTrade, D>();
  const fillOf = (t: EngineTrade) => {
    let f = fills.get(t);
    if (f === undefined) fills.set(t, (f = fillPrice(t)));
    return f;
  };
  const out = new Map<string, D>();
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
    for (let j = lo; j < sorted.length && sorted[j].timestamp <= t.timestamp; j++) if (sorted[j].block === block) candidates.push(sorted[j]);
    const r = referencePrice({ swap: { block: t.block, timestamp: t.timestamp }, feePct: a.feePct, priorTrades: candidates, medianSizeUsd: a.medianSizeUsd, fillOf });
    if (r.kind !== "prior_trade" && r.kind !== "prior_block_median") continue;
    out.set(t.id, totalCostPct({ side: t.side, fill: fillOf(t), reference: r.price }));
  }
  return out;
}
