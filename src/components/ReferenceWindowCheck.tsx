import Decimal from "decimal.js";
import type { ValidationResults } from "@/types/api";
import { fmtCount } from "./format";
import { fmtShare1 } from "./validation-data";

type Check = NonNullable<ValidationResults["referenceWindowCheck"]>;

const pp = (x: number) => `${new Decimal(x).toFixed(Math.abs(x) < 0.01 ? 3 : 2)} pp`;

/**
 * Screen 15's reference-window check (SPEC 4.5, the fee-unknown rule): on fee-known swaps, how often the
 * oversize median over 1 hour picks the same reference as over 6 hours, and the cost difference where it
 * does not. No pass mark was set, so it is shown as measured.
 */
export function ReferenceWindowCheck({ c }: { c: Check }) {
  return (
    <section className="card stack g4" aria-label="Reference window check">
      <div className="row between g2">
        <h2 className="h2">Reference: 1-hour against 6-hour median</h2>
        <span className="tag">Measured</span>
      </div>
      <span>
        <span className="num-lg">{fmtShare1(c.sameShare)}</span>
      </span>
      <p className="sm ink2">
        {fmtCount(c.sameReference)} of {fmtCount(c.sampled)} sampled swaps with a known fee pick the same reference trade either way.
        {c.costDiffMedianPp !== null && c.costDiffP90Pp !== null && (
          <>
            {" "}
            Where they differ and both give a price ({fmtCount(c.differentBothPriced)} swaps), the cost differs by {pp(c.costDiffMedianPp)} at the
            median and {pp(c.costDiffP90Pp)} at the 90th percentile.
          </>
        )}{" "}
        No pass mark was set for this check.
      </p>
    </section>
  );
}
