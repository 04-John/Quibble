import type { AuditSummary } from "@/types/api";
import { fmtCount, fmtPct, fmtRank } from "./format";
import { judgedShare } from "./report-data";
import { Stat } from "./Stat";

/**
 * Three figures of the summary strip (SPEC 3, counting decided 7 Dec 2026) in one flush card: the median
 * unexplained cost over judged legs, the wallet peer rank, and coverage: the swaps that could be judged,
 * fully or against peers, with exactly the report's count (`judgedShare`; owner, 12 Dec 2026). A figure the engine could not give reads "Not judged" or "No peer group".
 */
export function SummaryStats({ summary }: { summary: AuditSummary }) {
  const { medianUnexplainedPct: median, peerRank: rank } = summary;
  const judged = judgedShare(summary);
  return (
    <div className="card flush grid4">
      <Stat label="Median" note="Unexplained, per judged leg">
        {median === null ? "Not judged" : fmtPct(median)}
      </Stat>
      <Stat label="Peer rank" note={rank === null ? "Too few comparable trades" : "Share of peers who did better"}>
        {rank === null ? (
          "No peer group"
        ) : (
          <>
            {fmtRank(rank)}
            <span className="num-md ink3"> / 100</span>
          </>
        )}
      </Stat>
      <Stat label="Coverage" note="Swaps that could be judged, of all in this report">
        {fmtCount(judged.total)}
        <span className="num-md ink3"> of {fmtCount(judged.of)}</span>
      </Stat>
    </div>
  );
}
