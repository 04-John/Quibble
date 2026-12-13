import type { AuditResponse } from "@/types/api";
import { fmtCount } from "./format";
import { judgedShare } from "./report-data";

/**
 * The judged share (05 hero, M4 card; owner, 11 Dec 2026): two lines, fully judged and judged against
 * peers only (SPEC 4.5), then their total out of every leg. Audits saved before peer verdicts existed
 * show the total alone.
 */
export function JudgedShare({ summary }: { summary: AuditResponse["summary"] }) {
  const j = judgedShare(summary);
  return (
    <span className="stack gap-0.5">
      <span className="num-md">
        {fmtCount(j.total)} of {fmtCount(j.of)}
      </span>
      <span className="sm ink2">Swaps that could be judged, of all in this report</span>
      {j.peers !== null && (
        <>
          <span className="cap ink2">{fmtCount(j.full)} fully measured: fee, impact and extra cost</span>
          <span className="cap ink2">{fmtCount(j.peers)} judged against peers only</span>
        </>
      )}
    </span>
  );
}
