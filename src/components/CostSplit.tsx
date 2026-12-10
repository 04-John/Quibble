import type { AuditedLeg } from "@/types/api";
import { CostBar } from "./CostBar";
import { notJudgedReason } from "./confidence-reasons";

/**
 * The cost-split cell of a swap row: the list-size cost bar, or, when any part was not judged, the
 * reason in its place (for example "No recent price"). Never blank (hard rule 3).
 */
export function CostSplit({
  feePct,
  impactPct,
  unexplainedPct,
  reasons,
}: {
  feePct: number | null;
  impactPct: number | null;
  unexplainedPct: number | null;
  reasons: AuditedLeg["confidenceReasons"];
}) {
  if (feePct === null || impactPct === null || unexplainedPct === null) {
    return <span className="cap ink2">{notJudgedReason(reasons)}</span>;
  }
  return <CostBar size="list" feePct={feePct} impactPct={impactPct} unexplainedPct={unexplainedPct} />;
}
