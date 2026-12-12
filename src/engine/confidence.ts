// Confidence (SPEC 4.6), with the owner's decisions of 7 Dec 2026: a block
// median within 0.05% is judged by its age like a prior trade, and the 5-trade
// rule counts stored trades in blocks before the swap's block with a timestamp
// at or after T − 3600. Low legs are shown but left out of totals and grades.

import { D, dec, type DecimalInput } from "./decimal";
import type { ConfidenceCap } from "./fee";
import { MAX_AGE_SECONDS } from "./reference";

export type Confidence = "high" | "medium" | "low";

/** A prior-trade reference this old or newer can be high (SPEC 4.6). */
export const HIGH_MAX_AGE_SECONDS = 15;
/**
 * A one-second candle in a pool with a fee at or above this is low (SPEC 4.2, 4.6; owner, 12 Dec 2026, from
 * the Phase 5 cross-check: in such pools 7 of 100 candle closes agreed with the prior-trade reference within
 * 0.1%, because a close is a fill with the fee in it). Until 12 Dec the rule was "above 0.30%".
 */
export const CANDLE_HIGH_FEE_PCT = new D("0.1");
/** Fewer stored trades than this in the hour before the swap make the leg low (SPEC 4.6). */
export const MIN_RECENT_TRADES = 5;
export const RECENT_WINDOW_SECONDS = 3600;

export type ConfidenceReason =
  | "reference_over_15s"
  | "reference_over_60s"
  | "fee_tier_boundary"
  | "block_order_failed"
  | "second_candle"
  | "minute_candle"
  /** Before 12 Dec 2026 (fee above 0.30%); kept so older saved audits still read. No longer given. */
  | "candle_fee_over_030"
  /** Owner, 12 Dec 2026: a one-second candle in a pool with a fee of 0.1% or more. */
  | "candle_high_fee"
  | "no_recent_price"
  | "fee_lower_bound"
  | "fee_estimated"
  | "fee_unknown"
  /** Owner, 12 Dec 2026: a transfer-fee token in the pool; the fee is not used. */
  | "fee_unverified"
  | "impact_fallback"
  | "impact_fit_24h"
  | "no_impact"
  | "thin_recent_trading";

/** The parts of a reference result (SPEC 4.2) confidence looks at. */
export type ReferenceForConfidence =
  | { kind: "prior_trade"; ageSeconds: number }
  | { kind: "prior_block_median"; ageSeconds: number; blockOrderFailed: boolean }
  | { kind: "second_candle"; ageSeconds: number }
  | { kind: "minute_candle"; ageSeconds: number }
  | { kind: "no_recent_price" }
  | { kind: "need_block_order" | "need_second_candles" | "need_minute_candles" };

export interface ConfidenceInput {
  reference: ReferenceForConfidence;
  fee: { feePct: DecimalInput | null; confidenceCap: ConfidenceCap; feeIsLowerBound?: boolean; unverified?: string };
  impact: { source: "fit" | "fit_24h" | "constant_product" | "none"; confidenceCap: ConfidenceCap };
  /** From `recentTradeCount`. */
  recentTrades: number;
  /** The reference trade paid a market-cap fee tier and was within 2% of a tier boundary (PumpSwap, owner, 11 Dec 2026): medium at most. */
  feeTierBoundary?: boolean;
}

export interface ConfidenceResult {
  level: Confidence;
  /** Every condition that lowered the level, low ones first. Empty when high. */
  reasons: { level: "medium" | "low"; reason: ConfidenceReason }[];
}

/**
 * SPEC 4.6 (with 4.2 and 4.4): the leg's confidence is the lowest level any
 * condition gives it. High needs a prior-trade reference at most 15 s old and
 * an impact fitted from 20 or more trades.
 */
export function confidence(a: ConfidenceInput): ConfidenceResult {
  const found: { level: "medium" | "low"; reason: ConfidenceReason }[] = [];
  const add = (level: "medium" | "low", reason: ConfidenceReason) => found.push({ level, reason });

  const r = a.reference;
  switch (r.kind) {
    // Over 60 s only by rule 2b (owner, 10 Dec 2026): a prior trade up to 5 minutes old, medium at most.
    case "prior_trade":
      if (r.ageSeconds > MAX_AGE_SECONDS) add("medium", "reference_over_60s");
      else if (r.ageSeconds > HIGH_MAX_AGE_SECONDS) add("medium", "reference_over_15s");
      break;
    case "prior_block_median":
      if (r.blockOrderFailed) add("medium", "block_order_failed");
      if (r.ageSeconds > MAX_AGE_SECONDS) add("medium", "reference_over_60s");
      else if (!r.blockOrderFailed && r.ageSeconds > HIGH_MAX_AGE_SECONDS) add("medium", "reference_over_15s");
      break;
    case "second_candle":
      if (a.fee.feePct !== null && dec(a.fee.feePct).gte(CANDLE_HIGH_FEE_PCT)) add("low", "candle_high_fee");
      else add("medium", "second_candle");
      break;
    case "minute_candle":
      add("low", "minute_candle");
      break;
    case "no_recent_price":
      add("low", "no_recent_price");
      break;
    default:
      throw new Error(`confidence: the reference still needs data (${r.kind})`);
  }

  if (a.fee.unverified) add("low", "fee_unverified");
  else if (a.fee.confidenceCap === "low" || a.fee.feePct === null) add("low", "fee_unknown");
  if (a.feeTierBoundary) add("medium", "fee_tier_boundary");
  else if (a.fee.confidenceCap === "medium") add("medium", a.fee.feeIsLowerBound ? "fee_lower_bound" : "fee_estimated");

  if (a.impact.source === "none") add("low", "no_impact");
  else if (a.impact.source === "constant_product") add("medium", "impact_fallback");
  else if (a.impact.source === "fit_24h") add("medium", "impact_fit_24h");

  if (a.recentTrades < MIN_RECENT_TRADES) add("low", "thin_recent_trading");

  const reasons = [...found.filter((x) => x.level === "low"), ...found.filter((x) => x.level === "medium")];
  return { level: reasons.length === 0 ? "high" : reasons[0].level, reasons };
}

/**
 * SPEC 4.6 "fewer than 5 trades in the pool in the 60 minutes before the
 * swap": stored trades of any side or size in blocks before the swap's block
 * with a timestamp at or after T − 3600 (decided 7 Dec 2026).
 */
export function recentTradeCount(a: { swap: { block: number; timestamp: number }; trades: { block: number; timestamp: number }[] }): number {
  const from = a.swap.timestamp - RECENT_WINDOW_SECONDS;
  return a.trades.filter((t) => t.block < a.swap.block && t.timestamp >= from).length;
}

/** SPEC 4.6: high and medium legs enter totals; low legs are shown only. */
export function countsInTotals(level: Confidence): boolean {
  return level !== "low";
}

/**
 * SPEC 4.6 and 4.7 "Wallet totals are summed per leg": the wallet's
 * unexplained cost in USD over the legs that count in totals.
 */
export function walletUnexplainedTotal(a: { legs: { confidence: Confidence; unexplainedUsd: DecimalInput | null }[] }): { usd: D; legs: number } {
  let usd = new D(0);
  let legs = 0;
  for (const l of a.legs) {
    if (!countsInTotals(l.confidence)) continue;
    if (l.unexplainedUsd === null) throw new Error("walletUnexplainedTotal: a counted leg has no unexplained cost");
    usd = usd.plus(dec(l.unexplainedUsd));
    legs++;
  }
  return { usd, legs };
}
