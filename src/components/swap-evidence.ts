import Decimal from "decimal.js";
import type { AuditedLeg, AuditedSwap, AuditResponse } from "@/types/api";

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
