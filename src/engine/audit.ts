// One wallet's audit (SPEC 6 "What happens during a wallet audit", step 5): every leg
// through the reference price (4.2), total cost (4.3), fee and expected impact (4.4), peer
// rank (4.5), confidence (4.6) and grade (4.7); then the legs grouped into swaps (4.7) and
// the summary strip (SPEC 3, counting decided 7 Dec 2026).
//
// Pure, like the rest of the engine: the caller fetches the pool's trades, its fee, block
// orders and candles, and calls again with what a `need` result asks for.

import { confidence, countsInTotals, recentTradeCount, walletUnexplainedTotal, type ConfidenceResult } from "./confidence";
import { totalCostPct } from "./cost";
import { D, dec, median, type DecimalInput } from "./decimal";
import type { PoolFee } from "./fee";
import { legGrade, type Grade } from "./grade";
import { expectedImpact, fitImpact, fitPoints, fitWindow, MIN_FIT_TRADES, unexplained, WIDE_WINDOW_SECONDS, type ImpactResult } from "./impact";
import { peerCandidate, peerRank, WIDE_PEER_WINDOW_SECONDS, walletPeerRank, type PeerResult } from "./peers";
import { FEE_UNKNOWN_MEDIAN_WINDOW_SECONDS, peerVerdict, type PeerVerdict } from "./peerverdict";
import { EXTENDED_MAX_AGE_SECONDS, fillPrice, fromPriorTrades, MAX_AGE_SECONDS, medianSizeUsd, referencePrice, type Candle, type EngineTrade, type ReferenceResult } from "./reference";
import { groupSwaps, type SwapSummary } from "./swaps";
import { storedTradeCosts, type TradeCostCache } from "./tradecost";

export interface AuditLegInput {
  /** Optional: one per pool, shared by the legs audited in it (owner, 10 Dec 2026); changes no figure. */
  costCache?: TradeCostCache;
  /** The wallet's trade, as stored or as fetched (its id is the API trade id). */
  trade: EngineTrade;
  /** Position inside the transaction: the fourth segment of the trade id (SPEC 13). */
  order: number;
  /** The token the leg takes in and gives out (from_token_address, to_token_address). */
  inputMint: string;
  outputMint: string;
  pool: {
    address: string;
    dex: string;
    /** The owning program (pools.program), for the constant-product fallback; null if unknown. */
    program: string | null;
    reserveUsd: DecimalInput | null;
    /** When the reserve was saved, UNIX seconds. */
    reserveAt: number | null;
  };
  /** From `poolFee` (SPEC 4.4); for PumpSwap the swap's own fee, from its event (owner, 11 Dec 2026). */
  fee: PoolFee;
  /**
   * Optional: each window trade's own fee (PumpSwap market-cap tiers, SPEC 4.4), for references, the
   * fit and peers; without it every trade pays `fee.feePct`. `feeNearBoundary` marks a trade within 2%
   * of a tier boundary: a leg whose reference trade is one is medium at most.
   */
  feeOf?: (t: EngineTrade) => D;
  feeNearBoundary?: (t: EngineTrade) => boolean;
  /**
   * The pool's trades from at least T − 6 h − 60 s (the window, and the references of its
   * earliest trades) to T + 2 h (the widest peer window). The audited trade may be among them.
   * When the 6-hour window has fewer than 20 usable trades, the fit is taken over 24 hours
   * (owner, 9 Dec 2026), which needs trades from T − 24 h − 60 s: the leg asks for them.
   */
  poolTrades: EngineTrade[];
  /** The earliest timestamp `poolTrades` is complete from (UNIX seconds). */
  tradesFrom: number;
  /**
   * The latest timestamp `poolTrades` is complete to. The caller may first give trades to T + 30 min
   * (the peer window, SPEC 4.5); the leg asks for trades to T + 2 h only when that window has fewer
   * than 10 peers. Undefined: complete to T + 2 h (or to now, when nothing later can exist yet).
   */
  tradesTo?: number;
  /** Signatures of a block in order, or null when the RPC lookup failed (SPEC 4.2). */
  blockOrders?: Record<number, string[] | null>;
  /** Undefined until fetched; an empty list means the API returned none. */
  secondCandles?: Candle[];
  minuteCandles?: Candle[];
}

/** What the reference still needs fetched (SPEC 4.2). */
type ReferenceNeed = Extract<ReferenceResult, { kind: "need_block_order" | "need_second_candles" | "need_minute_candles" }>;

/** What the caller must fetch before the leg can be audited: data for the reference, or the pool's trades from `from` (the 24-hour fit). */
export type LegNeed = ReferenceNeed | { kind: "need_trades_24h"; from: number } | { kind: "need_trades_after"; to: number } | { kind: "need_trades_before"; from: number };

/** The judged references, and "no recent price" (SPEC 4.2). */
export type LegReference = Exclude<ReferenceResult, ReferenceNeed>;

export interface LegAudit {
  tradeId: string;
  txHash: string;
  order: number;
  block: number;
  timestamp: number;
  poolAddress: string;
  dex: string;
  side: EngineTrade["side"];
  inputMint: string;
  outputMint: string;
  sizeUsd: D;
  fillPrice: D;
  reference: LegReference;
  /** The swap's 6-hour median trade size, for the oversize rule (SPEC 4.2). */
  medianSizeUsd: D | null;
  /** SPEC 4.3. Null without a reference, and for a minute-candle reference (a rough estimate only). */
  totalCostPct: D | null;
  fee: PoolFee;
  impact: ImpactResult;
  /** Trades the fit used (sizes above zero): over 24 hours when the 24-hour fit was used, otherwise over 6. */
  fitTrades: number;
  /** SPEC 4.4. Null for a low leg (hard rule 3): it is shown, never counted or graded. */
  unexplainedPct: D | null;
  unexplainedUsd: D | null;
  /** SPEC 4.5. No rank without a total cost. */
  peers: PeerResult;
  /**
   * SPEC 4.5 peer verdict (owner, 10 Dec 2026): the gap to the peers' median and its band, for any leg
   * with a reference trade and 10 same-side peers. On a low leg it is the only judgement ("Judged against
   * peers", medium at most): no grade, no unexplained cost, nothing in the totals.
   */
  peerVerdict: PeerVerdict | null;
  /** Stored trades in the hour before the swap (SPEC 4.6). */
  recentTrades: number;
  confidence: ConfidenceResult;
  grade: Grade | null;
}

const NO_PEERS: PeerResult = { count: 0, rank: null, windowMinutes: 30 };

/**
 * DEXes whose fee is known to change over time for one pool, besides fees read as "at least" (4.4):
 * PumpSwap's fee tier follows the coin's market cap (SPEC 4.4, verified 9 Dec 2026). A peer verdict in
 * such a pool says "fee may vary" (owner, 10 Dec 2026). A DEX whose fee model is not verified is not listed.
 */
export const DYNAMIC_FEE_DEXES = new Set(["pumpswap"]);

/**
 * SPEC 4.2 to 4.7 for one leg. Returns `need` when the reference needs a block order or
 * candles the caller has not passed yet; never a guessed figure.
 */
export function auditLeg(a: AuditLegInput): { kind: "need"; need: LegNeed } | { kind: "done"; leg: LegAudit } {
  const t = a.trade;
  const swap = { block: t.block, timestamp: t.timestamp };
  const feePct = a.fee.feePct;
  const med = medianSizeUsd({ swap, trades: a.poolTrades });

  // Without the pool fee no reference can be taken (the prior fill is converted with it).
  let reference: LegReference = { kind: "no_recent_price" };
  if (feePct !== null) {
    const r = referencePrice({ swap, feePct, feeOf: a.feeOf, priorTrades: a.poolTrades, medianSizeUsd: med, blockOrders: a.blockOrders, secondCandles: a.secondCandles, minuteCandles: a.minuteCandles });
    if (r.kind === "need_block_order" || r.kind === "need_second_candles" || r.kind === "need_minute_candles") return { kind: "need", need: r };
    reference = r;
  }

  const fill = fillPrice(t);
  // A minute-candle reference is a rough estimate only, and "no recent price" has none: no total cost.
  const ref = reference;
  const total = ref.kind === "prior_trade" || ref.kind === "prior_block_median" || ref.kind === "second_candle" ? totalCostPct({ side: t.side, fill, reference: ref.price }) : null;

  // The fit's trades and the peers are costed in one pass: a stored trade's cost depends only
  // on the pool's trades, the fee and the median, so sharing it changes no figure.
  const peerSwap = { id: t.id, side: t.side, timestamp: t.timestamp, sizeUsd: t.sizeUsd };
  const inFit = fitWindow(swap);
  const isPeer = peerCandidate(peerSwap);
  const costs =
    feePct === null
      ? null
      : storedTradeCosts({ trades: a.poolTrades, feePct, feeOf: a.feeOf, medianSizeUsd: med, select: (x) => inFit(x) || (total !== null && isPeer(x, WIDE_PEER_WINDOW_SECONDS)) , cache: a.costCache });

  let impact: ImpactResult = { impactPct: null, source: "none", confidenceCap: "low" };
  let fitTrades = 0;
  if (feePct !== null && costs !== null) {
    const points = fitPoints({ swap, feePct, feeOf: a.feeOf, trades: a.poolTrades, medianSizeUsd: med, costs });
    fitTrades = points.filter((p) => p.sizeUsd.gt(0)).length;
    const fit = fitImpact({ points, feePct, cache: a.costCache });
    let fit24: ReturnType<typeof fitImpact> = null;
    if (!fit && fitTrades < MIN_FIT_TRADES) {
      // Owner, 9 Dec 2026: too few usable trades in 6 hours, so the fit is taken over 24 hours.
      const wideFrom = t.timestamp - WIDE_WINDOW_SECONDS - MAX_AGE_SECONDS;
      if (a.tradesFrom > wideFrom) return { kind: "need", need: { kind: "need_trades_24h", from: wideFrom } };
      const inWide = fitWindow(swap, WIDE_WINDOW_SECONDS);
      // Trades of the 6-hour window are already costed (or found to need a candle or RPC): only the older ones are new.
      const older = storedTradeCosts({ trades: a.poolTrades, feePct, feeOf: a.feeOf, medianSizeUsd: med, select: (x) => inWide(x) && !inFit(x) , cache: a.costCache });
      const widePoints = fitPoints({ swap, feePct, feeOf: a.feeOf, trades: a.poolTrades, medianSizeUsd: med, costs: new Map([...costs, ...older]), spanSeconds: WIDE_WINDOW_SECONDS });
      fit24 = fitImpact({ points: widePoints, feePct, cache: a.costCache });
      if (fit24) fitTrades = widePoints.filter((p) => p.sizeUsd.gt(0)).length;
    }
    impact = expectedImpact({ swap: { timestamp: t.timestamp, sizeUsd: t.sizeUsd }, fit, fit24, pool: a.pool });
  }

  const recentTrades = recentTradeCount({ swap, trades: a.poolTrades });
  // PumpSwap tiers: a reference trade within 2% of a tier boundary may have paid the next tier (owner, 11 Dec 2026).
  const refIds = reference.kind === "prior_trade" ? [reference.tradeId] : reference.kind === "prior_block_median" ? reference.tradeIds : [];
  const feeTierBoundary = a.feeNearBoundary !== undefined && a.poolTrades.some((x) => refIds.includes(x.id) && a.feeNearBoundary!(x));
  const conf = confidence({ reference, fee: a.fee, impact, recentTrades, feeTierBoundary });
  // With the fee unknown no reference was looked for, so "no recent price" is not a reason.
  if (feePct === null) conf.reasons = conf.reasons.filter((x) => x.reason !== "no_recent_price");

  const u = total !== null && countsInTotals(conf.level) ? unexplained({ totalCostPct: total, feePct, impactPct: impact.impactPct, sizeUsd: t.sizeUsd }) : { pct: null, usd: null };
  const peers = total !== null && feePct !== null && costs !== null ? peerRank({ swap: { ...peerSwap, costPct: total }, trades: a.poolTrades, feePct, medianSizeUsd: med, costs }) : NO_PEERS;
  // SPEC 4.5: fewer than 10 peers within 30 minutes widens the window to 2 hours, which needs the trades to T + 2 h.
  const wideTo = t.timestamp + WIDE_PEER_WINDOW_SECONDS;
  if (peers.windowMinutes === 120 && a.tradesTo !== undefined && a.tradesTo < wideTo) return { kind: "need", need: { kind: "need_trades_after", to: wideTo } };

  // SPEC 4.5 peer verdict (owner, 10 and 11 Dec 2026), for every swap with a reference trade and a peer group.
  const feeMayVary = a.fee.feeIsLowerBound || DYNAMIC_FEE_DEXES.has(a.pool.dex);
  let ownRef: ReferenceResult | null = null;
  let verdictMedian = med;
  if (feePct !== null) {
    ownRef = reference.kind === "prior_trade" || reference.kind === "prior_block_median" ? reference : null;
  } else {
    // Fee unknown: a prior trade within 60 s, else 5 minutes (no candle: it has no side), its raw fill
    // (fee 0), oversize judged against the median of the fetched hour, capped at medium as a verdict only.
    verdictMedian = medianSizeUsd({ swap, trades: a.poolTrades, windowSeconds: FEE_UNKNOWN_MEDIAN_WINDOW_SECONDS });
    const args = { swap, feePct: "0", priorTrades: a.poolTrades, medianSizeUsd: verdictMedian, blockOrders: a.blockOrders };
    ownRef = fromPriorTrades(args, MAX_AGE_SECONDS) ?? fromPriorTrades(args, EXTENDED_MAX_AGE_SECONDS);
    if (ownRef?.kind === "need_block_order") return { kind: "need", need: ownRef };
  }
  let verdict: PeerVerdict | null = null;
  if (ownRef) {
    const v = peerVerdict({ swap: { ...peerSwap, block: t.block, fill }, reference: ownRef, trades: a.poolTrades, feePct, feeOf: feePct === null ? undefined : a.feeOf, cache: a.costCache, medianSizeUsd: verdictMedian, tradesFrom: a.tradesFrom, tradesTo: a.tradesTo, feeMayVary });
    if (v.kind === "need_after") return { kind: "need", need: { kind: "need_trades_after", to: v.to } };
    if (v.kind === "need_before") return { kind: "need", need: { kind: "need_trades_before", from: v.from } };
    verdict = v.verdict;
  }

  return {
    kind: "done",
    leg: {
      tradeId: t.id,
      txHash: t.txHash,
      order: a.order,
      block: t.block,
      timestamp: t.timestamp,
      poolAddress: a.pool.address,
      dex: a.pool.dex,
      side: t.side,
      inputMint: a.inputMint,
      outputMint: a.outputMint,
      sizeUsd: new D(t.sizeUsd),
      fillPrice: fill,
      reference,
      medianSizeUsd: med,
      totalCostPct: total,
      fee: a.fee,
      impact,
      fitTrades,
      unexplainedPct: u.pct,
      unexplainedUsd: u.usd,
      peers,
      peerVerdict: verdict,
      recentTrades,
      confidence: conf,
      grade: legGrade({ unexplainedPct: u.pct, confidence: conf.level }),
    },
  };
}

export interface WalletAudit {
  swaps: SwapSummary[];
  summary: {
    /** Σ unexplained USD over judged legs (medium or high); null when none is judged. */
    totalUnexplainedUsd: D | null;
    /** Median unexplained % over judged legs. */
    medianUnexplainedPct: D | null;
    /**
     * Owner, 10 Dec 2026 (screen 09's cost bar): Σ fee USD and Σ expected-impact USD over judged legs,
     * each leg's percent of its size; with `totalUnexplainedUsd` they add up to the judged legs' total cost.
     * A fee read as "at least" (4.4) makes its part a lower bound. Null when no leg is judged.
     */
    totalFeeUsd: D | null;
    totalImpactUsd: D | null;
    /** SPEC 4.5 wallet peer rank. */
    peerRank: D | null;
    /** The judged legs with a peer group that the wallet peer rank covers (SPEC 4.5). */
    peerRankLegs: number;
    /** Comparable trades behind the wallet peer rank: each covered leg's peers, added up (a trade compared with two legs counts twice). */
    peerRankTrades: number;
    /** Legs judged against peers only (low confidence, with a peer verdict, SPEC 4.5); `judgedLegs` are the fully judged ones. */
    peerJudgedLegs: number;
    /** Median peer gap (SPEC 4.5) over every leg with a peer verdict, fully judged or not. Null when none has one. */
    medianPeerGapPct: D | null;
    judgedLegs: number;
    totalLegs: number;
    /** Transactions whose every leg is high, out of all transactions found. */
    coverage: { highTransactions: number; transactions: number };
  };
  /** Median unexplained % of judged legs per DEX, in order of first appearance. */
  dex: { dex: string; medianUnexplainedPct: D | null; judgedLegs: number }[];
}

/** SPEC 3 summary strip and DEX chart, and SPEC 4.7 swaps, from audited legs (counting decided 7 Dec 2026). */
export function auditWallet(a: { legs: LegAudit[] }): WalletAudit {
  const judged = a.legs.filter((l) => countsInTotals(l.confidence.level));

  const byTx = new Map<string, LegAudit[]>();
  for (const l of a.legs) byTx.set(l.txHash, [...(byTx.get(l.txHash) ?? []), l]);
  const highTransactions = [...byTx.values()].filter((legs) => legs.every((l) => l.confidence.level === "high")).length;

  const dexes = [...new Set(a.legs.map((l) => l.dex))];
  return {
    swaps: groupSwaps({
      legs: a.legs.map((l) => ({
        txHash: l.txHash,
        order: l.order,
        inputMint: l.inputMint,
        outputMint: l.outputMint,
        sizeUsd: l.sizeUsd,
        totalCostPct: l.totalCostPct,
        unexplainedUsd: l.unexplainedUsd,
        confidence: l.confidence.level,
      })),
    }),
    summary: {
      totalUnexplainedUsd: judged.length ? walletUnexplainedTotal({ legs: judged.map((l) => ({ confidence: l.confidence.level, unexplainedUsd: l.unexplainedUsd })) }).usd : null,
      medianUnexplainedPct: median(judged.map((l) => l.unexplainedPct!)),
      totalFeeUsd: judged.length ? judged.reduce((sum, l) => sum.plus(dec(l.fee.feePct!).mul(l.sizeUsd).div(100)), new D(0)) : null,
      totalImpactUsd: judged.length ? judged.reduce((sum, l) => sum.plus(dec(l.impact.impactPct!).mul(l.sizeUsd).div(100)), new D(0)) : null,
      peerRank: walletPeerRank({ legs: a.legs.map((l) => ({ judged: countsInTotals(l.confidence.level), rank: l.peers.rank })) }).rank,
      peerRankLegs: judged.filter((l) => l.peers.rank !== null).length,
      peerRankTrades: judged.filter((l) => l.peers.rank !== null).reduce((n, l) => n + l.peers.count, 0),
      peerJudgedLegs: a.legs.filter((l) => !countsInTotals(l.confidence.level) && (l.peerVerdict ?? null) !== null).length,
      medianPeerGapPct: median(a.legs.filter((l) => (l.peerVerdict ?? null) !== null).map((l) => l.peerVerdict!.gapPct)),
      judgedLegs: judged.length,
      totalLegs: a.legs.length,
      coverage: { highTransactions, transactions: byTx.size },
    },
    dex: dexes.map((dex) => {
      const mine = judged.filter((l) => l.dex === dex);
      return { dex, medianUnexplainedPct: median(mine.map((l) => l.unexplainedPct!)), judgedLegs: mine.length };
    }),
  };
}
