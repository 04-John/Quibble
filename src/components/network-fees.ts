import Decimal from "decimal.js";
import type { SwapFeesResponse } from "@/types/api";

/** A SOL amount as given, without exponent or trailing zeros: 0.000006648 -> "0.000006648 SOL". */
export const fmtSol = (sol: number) => `${new Decimal(sol).toFixed()} SOL`;

/** A USD amount that can be a fraction of a cent, to the route's 6 decimals, trimmed: 0.000384 -> "$0.000384"; 0 -> "$0". */
export const fmtTinyUsd = (usd: number) => `$${new Decimal(usd).abs().toDecimalPlaces(6).toFixed()}`;

export const OUTSIDE = "outside the extra cost";

/**
 * Screen 06's network fee line (owner, 13 Dec 2026): "Network fee and tips: X SOL ($Y), outside the extra cost.", X the
 * network fee (base + priority) plus any tip, as the route reads them; the USD part only when SOL's price was read.
 * Then the parts as read.
 */
export function feesLines(f: SwapFeesResponse): { line: string; parts: string } {
  const sol = new Decimal(f.networkFeeSol).plus(f.tipSol).toNumber();
  const usd = f.networkFeeUsd === null || f.tipUsd === null ? null : new Decimal(f.networkFeeUsd).plus(f.tipUsd).toNumber();
  const line = `Network fee and tips: ${fmtSol(sol)}${usd === null ? "" : ` (${fmtTinyUsd(usd)})`}, ${OUTSIDE}.`;
  const parts = [`Base fee ${fmtSol(f.baseFeeSol)}`, `priority fee ${fmtSol(f.priorityFeeSol)}`, f.tipSol > 0 ? `tip ${fmtSol(f.tipSol)}` : "no tip"].join(" · ");
  return { line, parts };
}

/** What the panel says when the route could not answer (429, 503, anything else but 404, which shows nothing). */
export const FEES_UNREAD = "Network fee and tips could not be read right now.";
