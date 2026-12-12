import type { ValidationResults } from "@/types/api";
import { fmtCount } from "./format";
import { fmtTiny } from "./validation-data";

type Check = NonNullable<ValidationResults["peerGapCheck"]>;

/**
 * Screen 15's peer-gap check (SPEC 4.5): on fee-known swaps, the peer verdict from exact total costs
 * against the one from fee-cancelled ratios. The criterion is that they match, so it passes when every
 * verdict lands in the same band.
 */
export function PeerGapCheck({ c }: { c: Check }) {
  const pass = c.sameBand === c.verdicts;
  return (
    <section className="card stack g4" aria-label="Peer-gap check">
      <div className="row between g2">
        <h2 className="h2">Peer gap: exact costs against fee-cancelled ratios</h2>
        <span className={`tag ${pass ? "sig" : ""}`}>{pass ? "Pass" : "Fail"}</span>
      </div>
      <span>
        <span className="num-lg">{fmtCount(c.sameBand)}</span>
        <span className="num-md ink3"> of {fmtCount(c.verdicts)}</span>
      </span>
      <p className="sm ink2">
        Peer verdicts on swaps with a known fee that land in the same band both ways. The largest difference in the gap is{" "}
        {fmtTiny(c.maxAbsGapDiffPct)} percentage points, rounding only. {fmtCount(c.noPeerGroup)} swaps had too few peers for a
        verdict.
      </p>
    </section>
  );
}
