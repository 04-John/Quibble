import type { AuditedLeg, AuditedSwap, AuditResponse } from "@/types/api";
import { shortAddress } from "./format";

export type CostlySwap = { swap: AuditedSwap & { unexplainedUsd: number }; pair: string };

/** A leg's pair as "ZEAL / SOL", with a short mint where a symbol is missing. */
function pairOf(leg: AuditedLeg): string {
  return `${leg.baseSymbol ?? shortAddress(leg.baseMint)} / ${leg.quoteSymbol ?? shortAddress(leg.quoteMint)}`;
}

/**
 * The costliest swaps on 09 (owner, 10 Dec 2026): judged swaps only, by unexplained USD as the audit
 * reports it for the whole transaction, largest first; ties go to the most recent. Only swaps that cost
 * more than expected are listed, so a swap that did better never appears under "Costliest". The pair is
 * the first leg's, with the number of further legs when there are more.
 */
export function costliestSwaps(audit: Pick<AuditResponse, "swaps" | "legs">, count = 3): CostlySwap[] {
  return audit.swaps
    .filter((s): s is AuditedSwap & { unexplainedUsd: number } => s.unexplainedUsd !== null && s.unexplainedUsd > 0)
    .sort((a, b) => b.unexplainedUsd - a.unexplainedUsd || b.timestamp - a.timestamp)
    .slice(0, count)
    .map((swap) => {
      const legs = audit.legs.filter((l) => l.txHash === swap.txHash).sort((a, b) => a.order - b.order);
      const more = legs.length > 1 ? ` +${legs.length - 1}` : "";
      return { swap, pair: legs.length ? pairOf(legs[0]) + more : shortAddress(swap.txHash) };
    });
}
