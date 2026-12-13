import type { AuditSummary } from "@/types/api";
import { fmtCount, fmtUsdSigned } from "./format";
import { Grade } from "./Grade";
import { walletGradeNote } from "./leads";
import { judgedShare } from "./report-data";
import { Stat } from "./Stat";
import { EXTRA_COST, EXTRA_COST_TIP } from "./terms";

const swapsText = (n: number) => (n === 1 ? "the one swap" : `the ${fmtCount(n)} swaps`);
const txText = (n: number) => (n === 1 ? "the one transaction" : `the ${fmtCount(n)} transactions`);

/**
 * Screen 17's last saved audit, as the current report reads it (owner, 13 Dec 2026): the wallet grade,
 * the extra cost over the fully measured swaps, and coverage, the swaps that could be judged fully or
 * against peers (`judgedShare`, the report's own count). No peer rank: it stays in the report itself.
 */
export function SavedAuditStats({ summary }: { summary: AuditSummary }) {
  const judged = judgedShare(summary);
  const total = summary.totalUnexplainedUsd;
  return (
    <div className="card flush grid4">
      <Stat
        label="Wallet grade"
        note={summary.walletGrade === null ? "No swap had every leg fully measured" : `Over ${txText(summary.walletGradeSwaps)} with every swap fully measured`}
      >
        {summary.walletGrade === null ? "Not graded" : <Grade grade={summary.walletGrade} size="xl" label="Wallet grade" title={walletGradeNote(summary) ?? undefined} />}
      </Stat>
      <Stat label={EXTRA_COST} note={total === null ? "No swap could be fully measured" : `Over ${swapsText(summary.judgedLegs)} fully measured`}>
        <span title={EXTRA_COST_TIP}>{total === null ? "Not judged" : fmtUsdSigned(total)}</span>
      </Stat>
      <Stat label="Coverage" note="Swaps that could be judged, of all in this report">
        {fmtCount(judged.total)}
        <span className="num-md ink3"> of {fmtCount(judged.of)}</span>
      </Stat>
    </div>
  );
}
