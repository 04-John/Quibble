import type { AuditResponse } from "@/types/api";
import { fmtRank, fmtUsdSigned, shortAddress } from "./format";
import { Logo } from "./Logo";

/** Days the audit window spans, as the report states it ("30 days"). */
export function windowDays(audit: Pick<AuditResponse, "window">): number {
  return Math.round((audit.window.end - audit.window.start) / 86400);
}

/**
 * "40 swaps", or "100 most recent swaps" when the wallet had more than the audit covered (owner, 9 Dec
 * 2026). Counts legs, the unit of the cap and of the swap list.
 */
export function swapCountText(audit: Pick<AuditResponse, "summary" | "notices">): string {
  const n = audit.summary.totalLegs;
  return `${n} ${audit.notices.moreSwaps ? "most recent " : ""}${n === 1 ? "swap" : "swaps"}`;
}

/**
 * The report card inside 08 Share (M7 at phone width): the logo, the wallet and window, the total
 * unexplained cost, the swap count and the wallet's peer rank, with the attribution line (DESIGN.md,
 * Attribution: on any shared image). Every figure comes from the audit's summary.
 */
export function ShareCard({ audit }: { audit: AuditResponse }) {
  const { totalUnexplainedUsd: total, peerRank } = audit.summary;
  const rank = peerRank === null ? null : `${fmtRank(peerRank)} / 100`;
  return (
    <div className="card dots stack g3 max-sm:gap-2">
      <span className="row between">
        <Logo href={null} className="min-h-0" />
        <span className="mono cap ink2">
          {shortAddress(audit.wallet)}
          <span className="desk-only"> · {windowDays(audit)} days</span>
        </span>
      </span>
      {/* Cheaper than expected shows in green, as on the report's hero, the shared view and the image. */}
      <span className={`num-xl max-sm:!text-[28px] max-sm:!leading-[32px] ${total !== null && total <= -0.005 ? "!text-on-hero-green" : ""}`}>
        {total === null ? "Not judged" : fmtUsdSigned(total)}
      </span>
      <span className="row between ink2 sm">
        <span>
          Unexplained<span className="desk-only"> cost</span>, {swapCountText(audit)}
        </span>
        <span className="mono whitespace-nowrap">
          {rank === null ? "No peer rank" : <><span className="desk-only">Peer rank</span><span className="phone-only">Rank</span> {rank}</>}
        </span>
      </span>
      <span className="cap ink3 desk-only">On-chain data provided by GeckoTerminal · Powered by CoinGecko API</span>
    </div>
  );
}
