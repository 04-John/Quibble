import type { AuditResponse } from "@/types/api";
import { coverageLine, findings } from "./findings";

/**
 * "What stands out" on screen 05 and M4: up to three plain-language findings from fixed templates
 * (owner, 11 Dec 2026), then the coverage line on its own whenever a swap could not be judged.
 */
export function Findings({ audit }: { audit: AuditResponse }) {
  const list = findings(audit);
  const coverage = coverageLine(audit);
  if (list.length === 0 && !coverage) return null;
  return (
    <section className="card stack gap-[18px]" aria-label="What stands out">
      <div className="row g2">
        <h2 className="h1 grow max-sm:text-[19px]">What stands out</h2>
        {list.length > 0 && (
          <span className="tag bg-highlight-wash">
            {list.length} finding{list.length === 1 ? "" : "s"}
          </span>
        )}
      </div>
      {list.map((f, i) => (
        <div key={f.kind} className="stack gap-[18px]">
          {i > 0 && <hr className="hair" />}
          <div className="row g3 top flex-nowrap">
            <span className={`avatar flex-none ${f.kind === "driver" ? "" : "s"}`}>{f.mark}</span>
            <p className="grow">{f.text}</p>
          </div>
        </div>
      ))}
      {coverage && (
        <>
          {list.length > 0 && <hr className="hair" />}
          <div className="row g3 top flex-nowrap">
            <span className="avatar s flex-none">{coverage.count}</span>
            <p className="grow ink2">{coverage.text}</p>
          </div>
        </>
      )}
    </section>
  );
}
