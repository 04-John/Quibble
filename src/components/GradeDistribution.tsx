import type { ValidationResults } from "@/types/api";
import { fmtCount, fmtPct } from "./format";
import { Grade } from "./Grade";
import { fmtShare } from "./index-data";

type Grades = NonNullable<ValidationResults["grades"]>;
const GRADES = ["A", "B", "C", "D", "F"] as const;

/**
 * Screen 15's grade distribution (SPEC 4.7; owner, 12 Dec 2026, the fixed bands kept): each band's share
 * of the index's trades, with the audited legs' share beside it, as published in `validation.json`.
 */
export function GradeDistribution({ g }: { g: Grades }) {
  const band = (grade: string, i: number) => {
    const b = g.bands.find((x) => x.grade === grade);
    if (!b) return "";
    if (b.upToPct !== null) return `up to ${fmtPct(b.upToPct)}`;
    const prev = g.bands[i - 1]?.upToPct;
    return prev == null ? "" : `above ${fmtPct(prev)}`;
  };
  return (
    <section className="card stack g5" aria-label="Grade distribution">
      <div className="row between g2">
        <h2 className="h2">Grade distribution</h2>
        <span className="sm ink2">
          Share of {fmtCount(g.indexTrades.n)} index trades in each band, and of {fmtCount(g.auditedLegs.n)} graded audited legs
        </span>
      </div>
      <div className="stack g3">
        {GRADES.map((grade, i) => {
          const share = g.indexTrades.shares[grade] ?? 0;
          return (
            <div key={grade} className="grid grid-cols-[32px_120px_1fr_88px_150px] items-center gap-3 max-sm:grid-cols-[32px_1fr_88px]">
              <Grade grade={grade} />
              <span className="cap ink2 max-sm:hidden">{band(grade, i)}</span>
              <span className="bar">
                <i className={grade === "A" ? "sig" : undefined} style={{ width: `${share * 100}%` }} />
              </span>
              <span className="mono sm r whitespace-nowrap">{fmtShare(share)}</span>
              <span className="cap ink2 r max-sm:hidden">Audited legs: {fmtShare(g.auditedLegs.shares[grade] ?? 0)}</span>
            </div>
          );
        })}
      </div>
      <p className="sm ink2">The bands are fixed. Most market trades grade A, which is what makes a C or worse meaningful.</p>
    </section>
  );
}
