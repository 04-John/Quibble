// Peer benchmark (SPEC 4.5), with the owner's decisions of 7 Dec 2026: peers
// are costed as for the impact fit (stored-trade references only, the audited
// swap's 6-hour median for the oversize rule); the 10-peer minimum counts
// costed peers; rank = 100 × peers strictly cheaper ÷ costed peers; time and
// size bounds inclusive; the trader's own other legs count like any trade.

import { D, dec, median, type DecimalInput } from "./decimal";
import type { EngineTrade, Side } from "./reference";
import { storedTradeCosts } from "./tradecost";

/** Fewest costed peers for a peer group (SPEC 4.5). */
export const MIN_PEERS = 10;
/** The first window, either side of the swap, in seconds (SPEC 4.5). */
export const PEER_WINDOW_SECONDS = 1800;
/** The widened window, either side of the swap, in seconds (SPEC 4.5). */
export const WIDE_PEER_WINDOW_SECONDS = 7200;

export interface PeerResult {
  /** Costed peers in the window used. */
  count: number;
  /** 0–100: the share of costed peers with a cost strictly below the trader's. Null: "no peer group". */
  rank: D | null;
  windowMinutes: 30 | 120;
}

/**
 * SPEC 4.5 peer candidates: same pool (the trades passed), same side, size between half and
 * twice the swap's (inclusive), within `window` seconds either side; never the swap itself.
 */
export function peerCandidate(swap: { id: string; side: Side; timestamp: number; sizeUsd: DecimalInput }): (t: EngineTrade, window: number) => boolean {
  const size = dec(swap.sizeUsd);
  const lo = size.div(2);
  const hi = size.mul(2);
  return (t, window) =>
    t.id !== swap.id && t.side === swap.side && Math.abs(t.timestamp - swap.timestamp) <= window && dec(t.sizeUsd).gte(lo) && dec(t.sizeUsd).lte(hi);
}

/**
 * SPEC 4.5: the leg's peer group and rank. `trades` are the pool's stored
 * trades from at least 2 h 1 min before the swap to 2 h after it (the extra
 * minute holds the earliest peers' references); the swap itself, matched by
 * id, is never its own peer. `swap.costPct` is the leg's total cost (SPEC 4.3).
 */
export function peerRank(a: {
  swap: { id: string; side: Side; timestamp: number; sizeUsd: DecimalInput; costPct: DecimalInput };
  trades: EngineTrade[];
  feePct: DecimalInput;
  medianSizeUsd: DecimalInput | null;
  /** Optional: `storedTradeCosts` over these trades, fee and median, worked out for at least every `peerCandidate`. */
  costs?: Map<string, D>;
}): PeerResult {
  const candidate = peerCandidate(a.swap);
  const costs = a.costs ?? storedTradeCosts({ trades: a.trades, feePct: a.feePct, medianSizeUsd: a.medianSizeUsd, select: (t) => candidate(t, WIDE_PEER_WINDOW_SECONDS) });
  const own = dec(a.swap.costPct);

  const group = (window: number) => a.trades.filter((t) => costs.has(t.id) && candidate(t, window)).map((t) => costs.get(t.id)!);
  for (const [window, windowMinutes] of [[PEER_WINDOW_SECONDS, 30], [WIDE_PEER_WINDOW_SECONDS, 120]] as const) {
    const peers = group(window);
    if (peers.length >= MIN_PEERS) {
      const below = peers.filter((c) => c.lt(own)).length;
      return { count: peers.length, rank: new D(below).mul(100).div(peers.length), windowMinutes };
    }
    if (windowMinutes === 120) return { count: peers.length, rank: null, windowMinutes };
  }
  throw new Error("unreachable");
}

/**
 * SPEC 4.5 "Wallet peer rank": the median of the per-leg ranks over judged
 * legs that have a peer group, with the number of legs it covers.
 */
export function walletPeerRank(a: { legs: { judged: boolean; rank: DecimalInput | null }[] }): { rank: D | null; legs: number } {
  const ranks = a.legs.filter((l) => l.judged && l.rank !== null).map((l) => l.rank!);
  return { rank: median(ranks), legs: ranks.length };
}
