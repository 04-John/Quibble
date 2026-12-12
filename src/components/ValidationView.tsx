import Link from "next/link";
import type { ValidationResults } from "@/types/api";
import { ConfidenceShares } from "./ConfidenceShares";
import { FeeConvention } from "./FeeConvention";
import { GradeDistribution } from "./GradeDistribution";
import { HandChecks } from "./HandChecks";
import { PeerGapCheck } from "./PeerGapCheck";
import { PropertyChecks } from "./PropertyChecks";
import { ReferenceWindowCheck } from "./ReferenceWindowCheck";
import { SecondMethod } from "./SecondMethod";
import { type ConventionNote, type ConventionRow, handRows, runLine, VALIDATION_DOC_URL, validationCounts } from "./validation-data";

/**
 * Screen 15 Validation results (SPEC 10.5; mobile from the same layout): lane A's Phase 5 run as
 * published. The stats lead with each check's count, failures named; then the hand-checked swaps, the
 * property checks with the investigation under the failure, the second method, the fee convention with
 * its open finding, the peer-gap and reference-window checks, the grade distribution, and confidence. The rest of the write-up is linked in the repository.
 */
export function ValidationView({ v, convention, notes }: { v: ValidationResults; convention: ConventionRow[]; notes: ConventionNote[] }) {
  const n = validationCounts(v);
  const stat = (no: string, label: string, figure: string, of: string | null, text: string, fails: string[]) => (
    <div className="stat stack g2 max-sm:border-l-0 max-sm:border-t max-sm:first:border-t-0">
      <span className="label">
        {no} / {label}
      </span>
      <span>
        <span className="num-lg">{figure}</span>
        {of && <span className="num-md ink3"> {of}</span>}
      </span>
      <span className="sm ink2">{text}</span>
      {fails.length > 0 && <span className="sm font-semibold">Fails: {fails.join("; ")}</span>}
    </div>
  );
  const [hand, handOf] = n.hand.split(" of ");
  const [props, propsOf] = n.properties.split(" of ");
  const [conv, convOf] = n.convention.split(" of ");
  return (
    <main className="wrap stack g10 pt10 pb16 enter max-sm:gap-4 max-sm:pt-2">
      <Link href="/method" className="link self-start">
        Method
      </Link>
      <div className="stack g3">
        <span className="label">Validation · {runLine(v)}</span>
        <h1 className="title">How we checked the numbers</h1>
        <p className="lg ink2 max-w-[760px]">Each check as published, so anyone can repeat it, including the ones that did not pass.</p>
      </div>

      <section className="card flush grid4" aria-label="Summary">
        {stat("01", "By hand", hand, `of ${handOf}`, "Hand-calculated swaps reproduced", [])}
        {stat("02", "Properties", props, `of ${propsOf}`, "Checks passing on the full dataset", n.failing)}
        {stat("03", "Second method", n.crossRate ?? "–", null, `Agreement between two reference methods (${n.cross} legs)`, [])}
        {stat("04", "Fee convention", conv, `of ${convOf}`, "Pools where removing the fee closes the buy/sell gap", n.conventionFailing)}
      </section>

      <div className="split g6">
        <HandChecks rows={handRows(v)} tolerance={v.handChecked.tolerancePp} docUrl={VALIDATION_DOC_URL} />
        <PropertyChecks properties={v.properties} />
      </div>

      <SecondMethod cross={v.crossCheck} />
      <FeeConvention rows={convention} notes={notes} />
      {(v.peerGapCheck || v.referenceWindowCheck) && (
        <div className="grid2 g6">
          {v.peerGapCheck && <PeerGapCheck c={v.peerGapCheck} />}
          {v.referenceWindowCheck && <ReferenceWindowCheck c={v.referenceWindowCheck} />}
        </div>
      )}
      {v.grades && <GradeDistribution g={v.grades} />}
      <ConfidenceShares c={v.confidence} />

      <p className="sm ink2">
        The full write-up, with the per-pool second-method table, is in the repository:{" "}
        <a className="link inline-flex" href={VALIDATION_DOC_URL} target="_blank" rel="noopener">
          docs/VALIDATION.md
        </a>
      </p>
    </main>
  );
}
