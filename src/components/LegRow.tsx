import type { AuditedLeg } from "@/types/api";
import { notJudgedReason } from "./confidence-reasons";
import { pairOf } from "./costliest";
import { fmtShortTime, fmtSignedPct, fmtUsd } from "./format";
import { LegGrade } from "./LegGrade";
import { TableRow } from "./TableRow";

export const LEG_ROW_COLUMNS = "112px 1fr 90px 130px 92px";

/**
 * A measured leg as it fills in on screen 04: time, pair, size, unexplained cost and grade. A leg
 * the engine could not judge shows the reason in the cost cell and a "Not judged" chip, never blanks.
 */
export function LegRow({ leg }: { leg: AuditedLeg }) {
  const pct = leg.unexplainedPct;
  return (
    <TableRow columns={LEG_ROW_COLUMNS} dim={leg.confidence === "low"}>
      <span className="mono sm ink2">{fmtShortTime(leg.timestamp)}</span>
      <span className="h3 truncate">{pairOf(leg)}</span>
      <span className="mono sm r">{fmtUsd(leg.sizeUsd)}</span>
      {pct === null ? (
        <span className="cap ink2 r truncate">{notJudgedReason(leg.confidenceReasons)}</span>
      ) : (
        <span className={`mono sm r ${pct < 0 && fmtSignedPct(pct) !== "0.00%" ? "sig" : ""}`}>{fmtSignedPct(pct)}</span>
      )}
      <LegGrade grade={leg.grade} />
    </TableRow>
  );
}
