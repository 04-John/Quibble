import type { ValidationResults } from "@/types/api";
import { fmtCount } from "./format";
import { CROSS_CHECK_NOTE, fmtShare1 } from "./validation-data";

/**
 * Screen 15's second method (SPEC 10.3): how often the prior-trade reference and the 1-second candle
 * agree, overall and by the pool's fee, with the published reason the two differ where the fee is high.
 */
export function SecondMethod({ cross }: { cross: ValidationResults["crossCheck"] }) {
  return (
    <section className="card stack g5" aria-label="Second method">
      <div className="row between g2">
        <h2 className="h2">Second method: prior trade against the 1-second candle</h2>
        <span className="sm ink2">
          {fmtCount(cross.legs)} audited legs sampled · {fmtCount(cross.withCandle)} with a candle
        </span>
      </div>
      <div className="grid3 g6">
        <div className="stack g2">
          <div className="row between">
            <span>All legs with a candle</span>
            <span className="mono font-bold">{cross.agreeRate === null ? "–" : fmtShare1(cross.agreeRate)}</span>
          </div>
          <span className="bar">
            <i style={{ width: `${(cross.agreeRate ?? 0) * 100}%` }} />
          </span>
          <span className="cap ink2">
            {fmtCount(cross.agree)} of {fmtCount(cross.withCandle)} agree within {cross.tolerancePct}%
          </span>
        </div>
        {cross.byFee.map((b) => (
          <div key={b.label} className="stack g2">
            <div className="row between">
              <span>Pools with a {b.label}</span>
              <span className="mono font-bold">{b.rate === null ? "–" : fmtShare1(b.rate)}</span>
            </div>
            <span className="bar">
              <i style={{ width: `${(b.rate ?? 0) * 100}%` }} />
            </span>
            <span className="cap ink2">
              {fmtCount(b.agree)} of {fmtCount(b.legs)} agree
            </span>
          </div>
        ))}
      </div>
      <p className="sm ink2">{CROSS_CHECK_NOTE}</p>
    </section>
  );
}
