import type { AuditedLeg } from "@/types/api";

type Reason = AuditedLeg["confidenceReasons"][number];

/**
 * The sentence for each reason a leg is not high confidence (SPEC 4.6). Wording follows the spec:
 * "Not judged: no recent price" (4.2), "Not judged: pool fee unknown" (4.4), "impact fitted over 24 hours" (4.4, 9 Dec).
 */
export const REASON_TEXT: Record<Reason, string> = {
  no_recent_price: "No recent price",
  fee_unknown: "Pool fee unknown",
  fee_unverified: "Pool fee unverified",
  no_impact: "No impact estimate",
  minute_candle: "Price from a minute candle",
  candle_fee_over_030: "Candle price in a pool with a fee above 0.30%",
  candle_high_fee: "Reference from a candle in a high-fee pool",
  thin_recent_trading: "Fewer than 5 trades in the hour before",
  reference_over_15s: "Price more than 15 seconds old",
  reference_over_60s: "Price from a trade 1 to 5 minutes old",
  fee_tier_boundary: "Fee tier uncertain near a boundary",
  block_order_failed: "Order in the block not known",
  second_candle: "Price from a one-second candle",
  fee_lower_bound: "Fee is a lower bound",
  fee_estimated: "Fee estimated for the DEX",
  impact_fallback: "Impact from the pool's reserves",
  impact_fit_24h: "Impact fitted over 24 hours",
};

/** The reasons that make a leg low ("Not judged"), most fundamental first (SPEC 4.6). */
export const LOW_ORDER: readonly Reason[] = ["no_recent_price", "fee_unverified", "fee_unknown", "no_impact", "minute_candle", "candle_high_fee", "candle_fee_over_030", "thin_recent_trading"];

/**
 * The reasons the current method gives for "Not judged", in LOW_ORDER: `candle_fee_over_030` (a candle in a
 * pool with a fee above 0.30%) appears only in audits from method version 1, before `candle_high_fee`.
 */
export const NOT_JUDGED_REASONS: Reason[] = LOW_ORDER.filter((r) => r !== "candle_fee_over_030");

/**
 * Why a leg was not judged, as one short phrase for a table cell: the most fundamental low reason it
 * carries. Falls back to "Low confidence" when the list names no low reason, so a cell is never blank.
 */
export function notJudgedReason(reasons: readonly Reason[]): string {
  const low = LOW_ORDER.find((r) => reasons.includes(r));
  return low ? REASON_TEXT[low] : "Low confidence";
}
