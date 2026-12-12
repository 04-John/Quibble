// The server audit flow's pure steps (SPEC 6 "What happens during a wallet audit", 7.5, 8):
// which legs are audited, which pool trades each needs, how stored and fetched trades are
// joined, and how an engine result becomes the API contract. No network or database here,
// so each step is tested with fixed inputs; src/data/audit.ts does the fetching.

import { METHOD_VERSION } from "../engine/method-version";
import { D, median } from "../engine/decimal";
import type { PeerVerdict } from "../engine/peerverdict";
import type { LegAudit, WalletAudit } from "../engine/audit";
import { WINDOW_SECONDS, MAX_AGE_SECONDS, type EngineTrade, type Side } from "../engine/reference";
import { WIDE_WINDOW_SECONDS } from "../engine/impact";
import { walletGrade } from "../engine/swaps";
import { PEER_WINDOW_SECONDS, WIDE_PEER_WINDOW_SECONDS } from "../engine/peers";
import type { AuditedLeg, AuditedSwap, AuditPeersResponse, AuditResponse } from "../types/api";
import type { WalletTrade } from "./coingecko";
import { toTradeRow } from "./collector";

/** SPEC 7.7: a saved audit newer than this is served as it is. */
export const SAVED_AUDIT_SECONDS = 600;
/** SPEC 7.6, hardening: an audit covers at most this many legs. */
export const LEG_CAP = 100;
/** SPEC 3: an audit covers the last 30 days (one wallet-trades window). */
export const AUDIT_WINDOW_SECONDS = 30 * 86_400;
/** How far before a swap its pool's trades are needed: the 6-hour window and the references of its earliest trades (SPEC 4.2, 4.4). */
export const TRADES_BEFORE_SECONDS = WINDOW_SECONDS + MAX_AGE_SECONDS;
/**
 * How far after a swap its pool's trades are fetched first: the 30-minute peer window (SPEC 4.5). The
 * leg asks for trades to T + 2 h only when that window has fewer than 10 peers.
 */
export const TRADES_AFTER_SECONDS = PEER_WINDOW_SECONDS;
/**
 * SPEC 4.4 fetching rule (owner, 10 Dec 2026): with the pool fee unknown the impact fit is never
 * used, so its 6-hour window is not fetched. The hour before the swap is: the 60-minute trade count
 * (SPEC 4.6) is shown on the leg; the references within 5 minutes and the ±30-minute peers fall inside.
 */
export const FEE_UNKNOWN_TRADES_BEFORE_SECONDS = 3600;

/** A Solana address: base58, 32 to 44 characters. */
export const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * The legs to audit: whole transactions, newest first, until the next one would pass the cap
 * (a transaction is never split). `capped`: some transaction was left out, so the wallet has
 * more swaps than the audit covers (owner, 9 Dec 2026: "100 most recent swaps"). `settled`:
 * wallet trades come newest first, so once a trade older than every kept leg has been seen,
 * no later page can change the result and paging stops.
 */
export function capLegs<T extends { txHash: string; timestamp: number }>(trades: T[], cap = LEG_CAP): { legs: T[]; capped: boolean; settled: boolean } {
  const byTx = new Map<string, T[]>();
  for (const t of trades) byTx.set(t.txHash, [...(byTx.get(t.txHash) ?? []), t]);
  const txs = [...byTx.values()].sort((a, b) => Math.max(...b.map((t) => t.timestamp)) - Math.max(...a.map((t) => t.timestamp)));
  const legs: T[] = [];
  let capped = false;
  for (const tx of txs) {
    if (legs.length + tx.length > cap) {
      capped = true;
      break;
    }
    legs.push(...tx);
  }
  const oldestKept = Math.min(...legs.map((t) => t.timestamp));
  return { legs, capped, settled: capped && trades.some((t) => t.timestamp < oldestKept) };
}

/**
 * The wallet's leg in the pool's base/quote terms (SPEC 4.1), keeping its API trade id.
 * Null when its tokens do not match the pool, an amount is zero, or it is flagged anomalous.
 */
export function walletLeg(t: WalletTrade, pool: { id: number; baseMint: string; quoteMint: string }): { trade: EngineTrade; order: number; inputMint: string; outputMint: string } | null {
  const row = toTradeRow(t, pool);
  if (!row || t.legIndex === null) return null;
  return {
    trade: { id: t.id, txHash: t.txHash, block: t.blockNumber, timestamp: t.timestamp, side: row.side, baseAmount: row.baseAmount, quoteAmount: row.quoteAmount, sizeUsd: row.volumeUsd },
    order: t.legIndex,
    inputMint: t.fromToken,
    outputMint: t.toToken,
  };
}

/** A closed time range, UNIX seconds, both ends included. */
export interface Range {
  from: number;
  to: number;
}

/** The most a leg's engine pass looks before its swap: the 24-hour fit window and its references' 60 s (SPEC 4.2, 4.4). */
export const LEG_TRADES_BEFORE_SECONDS = WIDE_WINDOW_SECONDS + MAX_AGE_SECONDS;
/** The most it looks after: the 2-hour peer window (SPEC 4.5). */
export const LEG_TRADES_AFTER_SECONDS = WIDE_PEER_WINDOW_SECONDS;

/**
 * The pool's trades one leg's engine pass can look at: T − 24 h − 60 s to T + 2 h, from trades
 * sorted by time. A pool with many legs holds the union of their windows; passing each leg only
 * its own changes no figure and saves the engine sorting and scanning the rest.
 */
export function legWindowTrades<T extends { timestamp: number }>(sorted: T[], swapTimestamp: number): T[] {
  const first = (ts: number) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (sorted[m].timestamp < ts) lo = m + 1;
      else hi = m;
    }
    return lo;
  };
  return sorted.slice(first(swapTimestamp - LEG_TRADES_BEFORE_SECONDS), first(swapTimestamp + LEG_TRADES_AFTER_SECONDS + 1));
}

/** The range of pool trades a swap at `T` needs first: from T − 6 h − 60 s (fee known) or T − 1 h (fee unknown) to T + 30 min, but never past `now`. */
export function rangeFor(T: number, now: number, feeKnown = true): Range {
  return { from: T - (feeKnown ? TRADES_BEFORE_SECONDS : FEE_UNKNOWN_TRADES_BEFORE_SECONDS), to: Math.min(T + TRADES_AFTER_SECONDS, now) };
}

/** Overlapping or touching ranges joined, in order. */
export function mergeRanges(ranges: Range[]): Range[] {
  const sorted = [...ranges].sort((a, b) => a.from - b.from);
  const out: Range[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.from <= last.to + 1) last.to = Math.max(last.to, r.to);
    else out.push({ ...r });
  }
  return out;
}

/** The parts of `need` outside `have` (both closed ranges); `have` null means nothing is held. */
export function missingRanges(need: Range, have: Range | null): Range[] {
  if (!have || have.to < need.from || have.from > need.to) return [need];
  const out: Range[] = [];
  if (need.from < have.from) out.push({ from: need.from, to: have.from - 1 });
  if (need.to > have.to) out.push({ from: have.to + 1, to: need.to });
  return out;
}

/** Most slices a busy range is split into at a time. */
export const MAX_SLICES = 16;
/** Pages one slice is expected to hold: a range expected to need more is split, so no single cursor chain outlasts the rest. */
export const PAGES_PER_SLICE = 12;

/**
 * A range's first trades/range page covered only `[firstOldest, to]` (newest first). If the rest,
 * `[from, firstOldest]`, is expected to need more than `PAGES_PER_SLICE` pages (judged by the first
 * page's span), it is split into slices of about that many pages, fetched in parallel, each following
 * its own cursor; otherwise one slice, the whole rest, and the caller simply follows the cursor. Cursor
 * paging fills every page, so a quiet range costs no extra calls. The oldest second is fetched again,
 * as the first page may have stopped inside it; trades are joined by key, so none repeats.
 */
export function slicesAfterFirstPage(range: Range, firstOldest: number, pagesPerSlice = PAGES_PER_SLICE, maxSlices = MAX_SLICES): Range[] {
  const rest = { from: range.from, to: firstOldest };
  if (rest.to < rest.from) return [];
  const span = Math.max(1, range.to - firstOldest + 1);
  const length = rest.to - rest.from + 1;
  const pages = Math.ceil(length / span);
  const n = Math.min(maxSlices, length, Math.max(1, Math.ceil(pages / pagesPerSlice)));
  const out: Range[] = [];
  for (let k = 0; k < n; k++) out.push({ from: rest.from + Math.floor((k * length) / n), to: rest.from + Math.floor(((k + 1) * length) / n) - 1 });
  return out;
}

/** A trade's identity across sources: the stored table's key (SPEC 7.2), amounts normalised. */
export function tradeKey(t: Pick<EngineTrade, "txHash" | "side" | "baseAmount" | "timestamp">): string {
  return `${t.txHash}|${t.side}|${new D(t.baseAmount as D | string).toFixed()}|${t.timestamp}`;
}

/**
 * The pool's trades for the engine: stored and fetched trades once each, and each wallet leg
 * in the place of its stored copy, so the engine finds it by its API id (SPEC 4.2: the swap
 * is never its own reference or peer).
 */
export function joinTrades(sources: EngineTrade[][], walletLegs: EngineTrade[]): EngineTrade[] {
  const byKey = new Map<string, EngineTrade>();
  for (const list of sources) for (const t of list) if (!byKey.has(tradeKey(t))) byKey.set(tradeKey(t), t);
  for (const w of walletLegs) byKey.set(tradeKey(w), w);
  return [...byKey.values()].sort((a, b) => a.timestamp - b.timestamp || a.block - b.block);
}

const num = (x: D | null): number | null => (x === null ? null : x.toNumber());

/** SPEC 7.5: one engine leg in the contract's shape. Figures become JSON numbers here only. */
export function toAuditedLeg(
  leg: LegAudit,
  pool: { name: string | null; baseMint: string; quoteMint: string },
  symbols: Map<string, string | null>,
  /** Where the pool's trades came from (owner, 10 Dec 2026). */
  tradeSources: TradeSource[] = [],
): AuditedLeg {
  const r = leg.reference;
  const reference: AuditedLeg["reference"] =
    r.kind === "prior_trade"
      ? { price: r.price.toNumber(), source: "prior_trade", ageSeconds: r.ageSeconds, txHash: r.txHash, ...(r.spreadPct ? { spreadPct: r.spreadPct.toNumber() } : {}) }
      : r.kind === "prior_block_median"
        ? { price: r.price.toNumber(), source: "prior_block_median", ageSeconds: r.ageSeconds, spreadPct: r.spreadPct.toNumber() }
        : r.kind === "second_candle"
          ? { price: r.price.toNumber(), source: "second_candle", ageSeconds: r.ageSeconds, uncertaintyPct: r.uncertaintyPct.toNumber() }
          : r.kind === "minute_candle"
            ? { price: r.price.toNumber(), source: "minute_candle", ageSeconds: r.ageSeconds }
            : null;
  return {
    txHash: leg.txHash,
    order: leg.order,
    blockNumber: leg.block,
    timestamp: leg.timestamp,
    poolAddress: leg.poolAddress,
    poolName: pool.name,
    dex: leg.dex,
    side: leg.side,
    baseMint: pool.baseMint,
    quoteMint: pool.quoteMint,
    baseSymbol: symbols.get(pool.baseMint) ?? null,
    quoteSymbol: symbols.get(pool.quoteMint) ?? null,
    sizeUsd: leg.sizeUsd.toNumber(),
    fillPrice: leg.fillPrice.toNumber(),
    reference,
    totalCostPct: num(leg.totalCostPct),
    feePct: num(leg.fee.feePct),
    feeSource: leg.fee.feeSource,
    feeIsLowerBound: leg.fee.feeIsLowerBound,
    expectedImpactPct: num(leg.impact.impactPct),
    impactSource: leg.impact.source,
    unexplainedPct: num(leg.unexplainedPct),
    unexplainedUsd: num(leg.unexplainedUsd),
    peers: { count: leg.peers.count, rank: num(leg.peers.rank), windowMinutes: leg.peers.windowMinutes },
    confidence: leg.confidence.level,
    confidenceReasons: leg.confidence.reasons.map((x) => x.reason),
    grade: leg.grade,
    sandwich: { probable: false },
    tradeSources,
    peerVerdict: leg.peerVerdict
      ? { gapPct: leg.peerVerdict.gapPct.toNumber(), band: leg.peerVerdict.band, peers: leg.peerVerdict.peers, windowMinutes: leg.peerVerdict.windowMinutes, basis: leg.peerVerdict.basis, feeMayVary: leg.peerVerdict.feeMayVary }
      : null,
  };
}

/** SPEC 4.7 swaps and the summary strip in the contract's shape. Each swap's time is its first leg's. */
export function toAuditResponse(a: {
  wallet: string;
  window: Range;
  createdAt: number;
  audit: WalletAudit;
  legs: AuditedLeg[];
  legsFailed: number;
  moreSwaps: boolean;
}): AuditResponse {
  const firstTime = new Map<string, number>();
  for (const l of a.legs) if (!firstTime.has(l.txHash)) firstTime.set(l.txHash, l.timestamp);
  const swaps: AuditedSwap[] = a.audit.swaps.map((s) => ({
    txHash: s.txHash,
    timestamp: firstTime.get(s.txHash)!,
    legCount: s.legs,
    inputUsd: num(s.inputUsd),
    status: s.status,
    totalCostUsd: num(s.totalCostUsd),
    totalCostPct: num(s.totalCostPct),
    unexplainedUsd: num(s.unexplainedUsd),
    unexplainedPct: num(s.unexplainedPct),
    grade: s.grade,
  }));
  const sm = a.audit.summary;
  return withWalletGrade({
    wallet: a.wallet,
    window: { start: a.window.from, end: a.window.to },
    createdAt: a.createdAt,
    fromSaved: false,
    // Owner, 12 Dec 2026: every audit is stamped with the method version it was made with.
    methodVersion: METHOD_VERSION,
    summary: {
      totalUnexplainedUsd: num(sm.totalUnexplainedUsd),
      medianUnexplainedPct: num(sm.medianUnexplainedPct),
      totalFeeUsd: num(sm.totalFeeUsd),
      totalImpactUsd: num(sm.totalImpactUsd),
      peerRank: num(sm.peerRank),
      peerRankLegs: sm.peerRankLegs,
      peerRankTrades: sm.peerRankTrades,
      peerJudgedLegs: sm.peerJudgedLegs,
      medianPeerGapPct: num(sm.medianPeerGapPct),
      // Filled by withWalletGrade from the swaps below.
      walletGrade: null,
      walletGradePct: null,
      walletGradeSwaps: 0,
      judgedLegs: sm.judgedLegs,
      totalLegs: sm.totalLegs,
      coverage: sm.coverage,
    },
    dex: a.audit.dex.map((d) => ({ dex: d.dex, medianUnexplainedPct: num(d.medianUnexplainedPct), judgedLegs: d.judgedLegs })),
    swaps,
    legs: a.legs,
    notices: { legsFailed: a.legsFailed, legCap: LEG_CAP, moreSwaps: a.moreSwaps, savedOnly: false },
  });
}

/**
 * The wallet grade (SPEC 4.7, owner, 12 Dec 2026), from the response's own swaps, so a fresh audit and a saved one
 * read it the same way (saved audits made before it existed included; no method change).
 */
export function withWalletGrade(r: AuditResponse): AuditResponse {
  const g = walletGrade({ swaps: r.swaps });
  return { ...r, summary: { ...r.summary, walletGrade: g.grade, walletGradePct: num(g.pct), walletGradeSwaps: g.swaps } };
}

/** The parts of `need` that none of `have` covers, in order (closed ranges). */
export function subtractRanges(need: Range, have: Range[]): Range[] {
  let out = [need];
  for (const h of mergeRanges(have)) out = out.flatMap((r) => missingRanges(r, h));
  return out;
}

/** The parts of `need` that `have` covers, merged and in order. */
export function intersectRanges(need: Range, have: Range[]): Range[] {
  return mergeRanges(have)
    .map((h) => ({ from: Math.max(need.from, h.from), to: Math.min(need.to, h.to) }))
    .filter((r) => r.from <= r.to);
}

/**
 * What a trades/range fetch holds completely when it stops after pages reaching back to second
 * `oldest` (pages come newest first): every trade after `oldest`, up to the range's end. Trades at
 * `oldest` itself may continue on the next page, so that second is not claimed. Null when nothing is.
 */
export function coveredAfterPartial(range: Range, oldest: number): Range | null {
  return oldest + 1 <= range.to ? { from: oldest + 1, to: range.to } : null;
}

/** Where a leg's pool trades came from (owner, 10 Dec 2026), shown on the swap's evidence. */
export type TradeSource = "collector" | "earlier_audit" | "fetched";
const SOURCE_ORDER: TradeSource[] = ["collector", "earlier_audit", "fetched"];

/** The sources of the segments that `window` touches, in a fixed order. */
export function tradeSources(window: Range, segments: { range: Range; source: TradeSource }[]): TradeSource[] {
  const hit = new Set(segments.filter((s) => s.range.from <= window.to && s.range.to >= window.from).map((s) => s.source));
  return SOURCE_ORDER.filter((s) => hit.has(s));
}

/**
 * Screen 06's peer table for one leg (owner, 11 Dec 2026; SPEC 4.5 peer verdict): the peers the verdict
 * used, cheapest first, each with its gap to the peers' median on the verdict's own formula, its total cost
 * when the pool fee is known, its size, time and shortened trader address; and where the swap stands.
 */
export function peerTable(a: { verdict: PeerVerdict; side: Side; trades: Map<string, EngineTrade> }): AuditPeersResponse {
  const med = median(a.verdict.members.map((m) => m.ratio))!;
  const gap = (r: D) => (a.side === "buy" ? r.div(med) : med.div(r)).minus(1).mul(100);
  const short = (s: string | undefined) => (s ? `${s.slice(0, 4)}…${s.slice(-4)}` : null);
  const rows = a.verdict.members
    .map((m) => {
      const t = a.trades.get(m.id)!;
      const cost = a.verdict.basis === "total_cost" ? (a.side === "buy" ? m.ratio.minus(1) : new D(1).minus(m.ratio)).mul(100) : null;
      return { g: gap(m.ratio), timestamp: t.timestamp, trader: short(t.sender), sizeUsd: new D(t.sizeUsd as D | string).toNumber(), totalCostPct: cost === null ? null : cost.toNumber() };
    })
    .sort((x, y) => x.g.comparedTo(y.g) || x.timestamp - y.timestamp);
  return {
    windowMinutes: a.verdict.windowMinutes,
    basis: a.verdict.basis,
    swapGapPct: a.verdict.gapPct.toNumber(),
    swapPosition: 1 + rows.filter((r) => r.g.lt(a.verdict.gapPct)).length,
    peers: rows.map((r, i) => ({ timestamp: r.timestamp, trader: r.trader, sizeUsd: r.sizeUsd, totalCostPct: r.totalCostPct, gapPct: r.g.toNumber(), position: i + 1 })),
  };
}

/**
 * After the trades after a swap are loaded for the peer window (SPEC 4.5, T + 2 h), the `tradesTo` the
 * engine gets: undefined (complete) once the trades reach the requested end, or the audit's own data time
 * when the end lies beyond it. Trades after the audit's time cannot exist yet, so the window is as
 * complete as it can be (owner, 12 Dec 2026: a swap within 2 hours before its audit failed after the
 * engine asked three times for trades from the future). Otherwise the end of what is loaded.
 */
export function tradesToAfterLoad(a: { loadedTo: number; wantedTo: number; dataEnd: number }): number | undefined {
  return a.loadedTo >= Math.min(a.wantedTo, a.dataEnd) ? undefined : a.loadedTo;
}
