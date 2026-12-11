// Peer verdict (owner, 10 and 11 Dec 2026; SPEC 4.5): how a swap's execution compares with its peers
// in the same pool, for every swap with a usable reference trade and a peer group, whether or not its
// pool fee is known. On the ratio R = fill ÷ reference the pool's fee cancels between the swap and
// its peers when every peer's reference trade is on the same side as the swap's (peergap.ts), so a
// swap with the fee unknown can still be compared: "Judged against peers", medium at most, with no
// grade or unexplained cost. Peers follow SPEC 4.5 (same pool and side, half to double the size,
// ±30 minutes, ±2 hours when fewer than 10), costed from stored trades only as for the peer rank.

import { D, dec, median, type DecimalInput } from "./decimal";
import { peerGapPct } from "./peergap";
import { MIN_PEERS, peerCandidate, PEER_WINDOW_SECONDS, WIDE_PEER_WINDOW_SECONDS } from "./peers";
import { fillPrice, MAX_AGE_SECONDS, OVERSIZE_FACTOR, referencePrice, type EngineTrade, type ReferenceResult, type Side } from "./reference";

/** A swap outside the peers' hinges is called cheaper or costlier only when its gap is at least this many percentage points (owner, 10 Dec 2026). */
export const PEER_GAP_FLOOR_PCT = new D("0.05");
/** The oversize median of a fee-unknown swap's peer verdict is taken over this window, the hour the audit fetches (owner, 11 Dec 2026). */
export const FEE_UNKNOWN_MEDIAN_WINDOW_SECONDS = 3600;

export type PeerBand = "cheaper" | "in_line" | "costlier";

export interface PeerVerdict {
  /** Percent; positive: costlier than the peers' median (SPEC 4.5, peergap.ts). */
  gapPct: D;
  band: PeerBand;
  /** Peers in the group used. */
  peers: number;
  windowMinutes: 30 | 120;
  /** "total_cost": the fee is known and each R is 1 ± the trade's total cost; "fill_ratio": the fee is unknown and R is against the reference trade's raw fill. */
  basis: "total_cost" | "fill_ratio";
  /** The pool's fee may change within the peer window (a dynamic fee): the comparison assumes it does not. */
  feeMayVary: boolean;
}

/**
 * Tukey's hinges (owner, 11 Dec 2026; SPEC 4.5): the lower hinge is the median of the lower half of
 * the sorted values, the upper hinge the median of the upper half; with an odd count the median value
 * belongs to both halves. Null for an empty list.
 */
export function tukeyHinges(values: DecimalInput[]): { q1: D; q3: D } | null {
  if (values.length === 0) return null;
  const v = values.map(dec).sort((a, b) => a.comparedTo(b));
  const half = Math.ceil(v.length / 2);
  return { q1: median(v.slice(0, half))!, q3: median(v.slice(v.length - half))! };
}

/**
 * The band (owner, 10 Dec 2026): "costlier" or "cheaper than most peers" only when the swap's ratio is
 * strictly outside the hinges on that side and its gap is at least 0.05 percentage points; a ratio
 * exactly on a hinge is inside. For a buy a higher ratio is costlier; for a sell a lower one is.
 */
export function peerBand(a: { side: Side; ratio: DecimalInput; q1: DecimalInput; q3: DecimalInput; gapPct: DecimalInput }): PeerBand {
  const r = dec(a.ratio);
  const gap = dec(a.gapPct);
  const above = r.gt(dec(a.q3));
  const below = r.lt(dec(a.q1));
  const costlierSide = a.side === "buy" ? above : below;
  const cheaperSide = a.side === "buy" ? below : above;
  if (costlierSide && gap.gte(PEER_GAP_FLOOR_PCT)) return "costlier";
  if (cheaperSide && gap.lte(PEER_GAP_FLOOR_PCT.neg())) return "cheaper";
  return "in_line";
}

/** The side of a reference's trade: a prior trade's own; a block median's when all its trades share it; null for a mixed block or a candle. */
export function referenceSide(ref: ReferenceResult, trades: Pick<EngineTrade, "id" | "side">[]): Side | null {
  if (ref.kind === "prior_trade") return ref.priorSide;
  if (ref.kind !== "prior_block_median") return null;
  const sides = new Set(ref.tradeIds.map((id) => trades.find((t) => t.id === id)?.side));
  return sides.size === 1 && !sides.has(undefined) ? ([...sides][0] as Side) : null;
}

/**
 * Each selected stored trade's R = fill ÷ reference and its reference trade's side, the reference taken
 * from stored trades alone as for the peer rank (SPEC 4.5 "Counting peers"): a prior trade, or a block
 * median within 0.05%; a trade needing a candle or an RPC lookup is left out. `feePct` "0" (fee unknown)
 * takes the reference trade's raw fill; with all trades of one reference side that spread test is exact,
 * and a mixed block has no side anyway.
 */
export function storedTradeRatios(a: { trades: EngineTrade[]; feePct: DecimalInput; medianSizeUsd: DecimalInput | null; select: (t: EngineTrade) => boolean }): Map<string, { ratio: D; refSide: Side }> {
  const sorted = [...a.trades].sort((x, y) => x.timestamp - y.timestamp || x.block - y.block);
  const limit = a.medianSizeUsd === null ? null : dec(a.medianSizeUsd).mul(OVERSIZE_FACTOR);
  const normal = sorted.map((t) => limit === null || dec(t.sizeUsd).lte(limit));
  const out = new Map<string, { ratio: D; refSide: Side }>();
  let lo = 0;
  for (const t of sorted) {
    if (!a.select(t)) continue;
    while (sorted[lo].timestamp < t.timestamp - MAX_AGE_SECONDS) lo++;
    let block = -1;
    for (let j = lo; j < sorted.length && sorted[j].timestamp <= t.timestamp; j++) if (normal[j] && sorted[j].block < t.block && sorted[j].block > block) block = sorted[j].block;
    if (block < 0) continue;
    const candidates: EngineTrade[] = [];
    for (let j = lo; j < sorted.length && sorted[j].timestamp <= t.timestamp; j++) if (sorted[j].block === block) candidates.push(sorted[j]);
    const r = referencePrice({ swap: { block: t.block, timestamp: t.timestamp }, feePct: a.feePct, priorTrades: candidates, medianSizeUsd: a.medianSizeUsd });
    if (r.kind !== "prior_trade" && r.kind !== "prior_block_median") continue;
    const refSide = referenceSide(r, candidates);
    if (refSide === null) continue;
    out.set(t.id, { ratio: fillPrice(t).div(r.price), refSide });
  }
  return out;
}

/**
 * SPEC 4.5 peer verdict for one swap. `reference` is the swap's own: with the fee known, its SPEC 4.2
 * reference; with it unknown, a prior trade within 60 s or else 5 minutes taken with fee 0 (its raw
 * fill). `medianSizeUsd` is the oversize median its peers' references use: the 6-hour one with the
 * fee known, the fetched hour's with it unknown. Asks for the trades to T + 2 h, and back to
 * T − 2 h − 60 s, when the 30-minute group is short and they are not held; `verdict` null when there is no usable reference side or no
 * group of 10.
 */
export function peerVerdict(a: {
  swap: { id: string; side: Side; timestamp: number; block: number; sizeUsd: DecimalInput; fill: D };
  reference: ReferenceResult;
  trades: EngineTrade[];
  feePct: DecimalInput | null;
  medianSizeUsd: DecimalInput | null;
  /** As `AuditLegInput.tradesFrom`: the trades are complete from here. */
  tradesFrom: number;
  /** As `AuditLegInput.tradesTo`: undefined when the trades are complete to T + 2 h. */
  tradesTo: number | undefined;
  feeMayVary: boolean;
}): { kind: "need_after"; to: number } | { kind: "need_before"; from: number } | { kind: "done"; verdict: PeerVerdict | null } {
  const side = referenceSide(a.reference, a.trades);
  if (side === null || !("price" in a.reference)) return { kind: "done", verdict: null };
  const ratio = a.swap.fill.div(a.reference.price);
  const candidate = peerCandidate(a.swap);
  const ratios = storedTradeRatios({ trades: a.trades, feePct: a.feePct ?? "0", medianSizeUsd: a.medianSizeUsd, select: (t) => candidate(t, WIDE_PEER_WINDOW_SECONDS) });
  const group = (window: number) => a.trades.filter((t) => candidate(t, window) && ratios.get(t.id)?.refSide === side).map((t) => ratios.get(t.id)!.ratio);
  let peers = group(PEER_WINDOW_SECONDS);
  let windowMinutes: 30 | 120 = 30;
  if (peers.length < MIN_PEERS) {
    // The widened window needs the trades to T + 2 h, and back to T − 2 h with each early peer's 60 s look-back.
    const wideTo = a.swap.timestamp + WIDE_PEER_WINDOW_SECONDS;
    const wideFrom = a.swap.timestamp - WIDE_PEER_WINDOW_SECONDS - MAX_AGE_SECONDS;
    if (a.tradesTo !== undefined && a.tradesTo < wideTo) return { kind: "need_after", to: wideTo };
    if (a.tradesFrom > wideFrom) return { kind: "need_before", from: wideFrom };
    peers = group(WIDE_PEER_WINDOW_SECONDS);
    windowMinutes = 120;
    if (peers.length < MIN_PEERS) return { kind: "done", verdict: null };
  }
  const gapPct = peerGapPct({ side: a.swap.side, ratio, peerRatios: peers })!;
  const h = tukeyHinges(peers)!;
  return {
    kind: "done",
    verdict: { gapPct, band: peerBand({ side: a.swap.side, ratio, q1: h.q1, q3: h.q3, gapPct }), peers: peers.length, windowMinutes, basis: a.feePct === null ? "fill_ratio" : "total_cost", feeMayVary: a.feeMayVary },
  };
}
