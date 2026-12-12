import Decimal from "decimal.js";
import type { AuditedLeg, AuditedSwap, AuditPeersResponse, AuditResponse } from "@/types/api";

/** A part of a leg's cost in USD: its percent of the leg's size (decimal maths, hard rule 6). Display only. */
export function partUsd(sizeUsd: number, pct: number | null): number | null {
  if (pct === null) return null;
  return new Decimal(sizeUsd).times(pct).div(100).toNumber();
}

export const REFERENCE_SOURCE_TEXT: Record<NonNullable<AuditedLeg["reference"]>["source"], string> = {
  prior_trade: "Prior trade",
  prior_block_median: "Median of the block before",
  second_candle: "1-second candle",
  minute_candle: "1-minute candle",
};

export const FEE_SOURCE_TEXT: Record<AuditedLeg["feeSource"], string> = {
  pool: "the pool's own record",
  name: "the pool's name",
  onchain: "the pool account on chain",
  "program-fixed": "the DEX program's fixed rate",
  default: "the DEX's default rate",
  unknown: "unknown",
};

export const IMPACT_SOURCE_TEXT: Record<AuditedLeg["impactSource"], string> = {
  fit: "fitted on the pool's trades over the 6 hours before",
  fit_24h: "fitted on the pool's trades over 24 hours",
  constant_product: "a constant-product estimate from the pool's reserves",
  none: "none",
};

export const TRADE_SOURCE_TEXT: Record<AuditedLeg["tradeSources"][number], string> = {
  collector: "stored by the collector",
  earlier_audit: "stored by an earlier audit",
  fetched: "fetched for this audit",
};

/** "4 s earlier", "2 min 4 s earlier". */
export function ageText(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s} s earlier`;
  return `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ""} earlier`;
}

/** A price to five significant figures, without trailing zeros lost: 0.0041204 -> "0.0041204", 151.234 -> "151.23". */
export function fmtPrice(price: number): string {
  const d = new Decimal(price).toSignificantDigits(5);
  return d.abs().gte(1000) ? d.toNumber().toLocaleString("en-US", { maximumFractionDigits: 2 }) : d.toFixed();
}

/** The swaps newest first, with this one's place and its neighbours, for Previous and Next. */
export function swapNav(audit: Pick<AuditResponse, "swaps">, txHash: string) {
  const list = [...audit.swaps].sort((a, b) => b.timestamp - a.timestamp);
  const i = list.findIndex((s) => s.txHash === txHash);
  return { index: i, count: list.length, previous: i > 0 ? list[i - 1] : null, next: i >= 0 && i < list.length - 1 ? list[i + 1] : null };
}

/** The legs of one transaction, in order. */
export function legsOf(audit: Pick<AuditResponse, "legs">, swap: AuditedSwap): AuditedLeg[] {
  return audit.legs.filter((l) => l.txHash === swap.txHash).sort((a, b) => a.order - b.order);
}

export type PeerTableRow = { key: string; you: boolean; timestamp: number; trader: string; sizeUsd: number; costPct: number | null; position: number };

/**
 * Screen 06's peer table from `GET /api/audit/peers`: the peers the leg's verdict used and the swap
 * itself, cheapest first, the swap placed at `swapPosition`. The cost column is the total cost when
 * the fee is known and the gap to the peers' median when it is not (basis "fill_ratio"). Positions
 * count the swap and its peers together.
 */
export function peerTable(
  resp: Pick<AuditPeersResponse, "basis" | "swapGapPct" | "swapPosition" | "peers">,
  leg: Pick<AuditedLeg, "timestamp" | "sizeUsd" | "totalCostPct" | "txHash" | "order">,
  you: string,
): PeerTableRow[] {
  const total = resp.basis === "total_cost";
  const peers = [...resp.peers].sort((a, b) => a.position - b.position);
  const own: Omit<PeerTableRow, "position"> = {
    key: `you:${leg.txHash}:${leg.order}`,
    you: true,
    timestamp: leg.timestamp,
    trader: you,
    sizeUsd: leg.sizeUsd,
    costPct: total ? leg.totalCostPct : resp.swapGapPct,
  };
  const rows: Omit<PeerTableRow, "position">[] = peers.map((p, i) => ({
    key: `peer:${i}:${p.timestamp}`,
    you: false,
    timestamp: p.timestamp,
    trader: p.trader ?? "Unknown",
    sizeUsd: p.sizeUsd,
    costPct: total ? p.totalCostPct : p.gapPct,
  }));
  const at = Math.min(Math.max(resp.swapPosition - 1, 0), rows.length);
  rows.splice(at, 0, own);
  return rows.map((r, i) => ({ ...r, position: i + 1 }));
}

/** Rows on each side of the swap at first, and how many more each "Show more" adds on each side. */
export const PEERS_AROUND = 2;
export const PEERS_STEP = 25;

/** The rows shown: up to `around` on each side of the swap, filled from the other side at an end. */
/**
 * What each peer count on screen 06 counts (owner, 12 Dec 2026, late night: the FAUCAT swap showed 29, 18
 * and 19 with nothing to tell them apart). The rank counts every similar trade with a known cost (SPEC 4.5,
 * "Counting peers"); the verdict compares only those priced from a reference trade on the same side as this
 * swap's, so the pool fee cancels ("Same reference side"); the table's positions count this swap too.
 */
export function peerCountsNote(a: { rankPeers: number; rankWindow: number; rank: number | null; verdictPeers: number; verdictWindow: number }): string {
  // The two groups can have different windows: each widens to 2 hours on its own count (SPEC 4.5).
  const rank = a.rank === null ? "" : `The peer rank counts the ${a.rankPeers} similar trades with a known cost within ${a.rankWindow} minutes. `;
  const verdict = `The verdict compares the ${a.verdictPeers} within ${a.verdictWindow} minutes priced from a reference trade on the same side as this swap's, so the pool fee cancels. `;
  return `${rank}${verdict}Positions include this swap.`;
}

export function rowsAround(rows: PeerTableRow[], around = PEERS_AROUND): PeerTableRow[] {
  const i = rows.findIndex((r) => r.you);
  const from = Math.max(0, Math.min(i - around, rows.length - (2 * around + 1)));
  return rows.slice(from, from + 2 * around + 1);
}

export const PEER_BAND_TEXT: Record<NonNullable<AuditedLeg["peerVerdict"]>["band"], string> = {
  cheaper: "Cheaper than most peers",
  in_line: "In line with peers",
  costlier: "Costlier than most peers",
};
