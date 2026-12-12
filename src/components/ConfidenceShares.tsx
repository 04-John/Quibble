import type { ValidationResults } from "@/types/api";
import { fmtCount } from "./format";
import { fmtShare1 } from "./validation-data";

/** Screen 15's confidence shares (SPEC 10.5): every collected trade, and the audited legs, at each level. */
export function ConfidenceShares({ c }: { c: ValidationResults["confidence"] }) {
  const levels = [
    { cls: "conf", name: "High", trades: c.high, legs: c.auditedHigh, sig: true },
    { cls: "conf med", name: "Medium", trades: c.medium, legs: c.auditedMedium, sig: false },
    { cls: "conf low", name: "Low, not judged", trades: c.low, legs: c.auditedLow, sig: false },
  ];
  return (
    <section className="card stack g5" aria-label="Confidence across all trades">
      <div className="row between g2">
        <h2 className="h2">Confidence across all trades</h2>
        <span className="sm ink2">
          Share of {fmtCount(c.trades)} collected trades at each level, and of {fmtCount(c.auditedLegs)} audited legs
        </span>
      </div>
      <div className="grid3 g6">
        {levels.map((l) => (
          <div key={l.name} className="stack g2">
            <div className="row between">
              <span className={l.cls}>{l.name}</span>
              <span className="mono">{fmtShare1(l.trades)}</span>
            </div>
            <span className="bar">
              <i className={l.sig ? "sig" : undefined} style={{ width: `${l.trades * 100}%` }} />
            </span>
            <span className="cap ink2">Audited legs: {fmtShare1(l.legs)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
