import type { ValidationResults } from "@/types/api";
import { Chip } from "./Chip";
import { fmtDetail } from "./validation-data";

const Tick = () => (
  <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 5.2l2 2 4-4.4" />
  </svg>
);
const Cross = () => (
  <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <path d="M2.5 2.5l5 5M7.5 2.5l-5 5" />
  </svg>
);

/**
 * Screen 15's property checks (SPEC 10.2): each property with Pass or Fail exactly as published, its
 * detail, and for a failure the investigation under it. A failure is never hidden or softened.
 */
export function PropertyChecks({ properties }: { properties: ValidationResults["properties"] }) {
  return (
    <section className="side card stack g4" aria-label="Property checks">
      <h2 className="h2">Property checks</h2>
      <div className="stack">
        {properties.map((p) => (
          <div key={p.key} className={`step ${p.pass ? "done" : "fail"}`}>
            <b>{p.pass ? <Tick /> : <Cross />}</b>
            <span className="grow stack g1">
              <span className="row between g2 flex-nowrap items-start">
                <span className="font-semibold">{p.name}</span>
                <Chip tone={p.pass ? "green" : "ink"} className="shrink-0">
                  {p.pass ? "Pass" : "Fail"}
                </Chip>
              </span>
              <span className="sm ink2">{fmtDetail(p.detail)}</span>
              {p.note && <span className="sm">{p.note}</span>}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
