import { Chip } from "./Chip";
import { TableRow } from "./TableRow";
import type { HandRow } from "./validation-data";

const COLUMNS = "minmax(220px,2fr) minmax(170px,1.2fr) 96px";

/** Screen 15's hand-checked swaps (SPEC 10.1): every swap as published, by hand against the engine. */
export function HandChecks({ rows, tolerance, docUrl }: { rows: HandRow[]; tolerance: number; docUrl: string }) {
  return (
    <section className="main card flush" aria-label="Hand-checked swaps">
      <div className="head row between g3">
        <h2 className="h2">Hand-checked swaps</h2>
        <a className="link" href={docUrl} target="_blank" rel="noopener">
          Open the full table in the repo
        </a>
      </div>
      <div className="scroll desk-only">
        <TableRow columns={COLUMNS} minWidth={560} head>
          <span className="label">Swap</span>
          <span>By hand → engine</span>
          <span className="r">Result</span>
        </TableRow>
        <div className="rows">
          {rows.map((r) => (
            <TableRow key={r.id} columns={COLUMNS} minWidth={560} className="py-2">
              <span className="stack min-w-0">
                <span className="h3">
                  {r.id}: {r.label}
                </span>
                <a className="mono cap ink2 underline-offset-2 hover:underline" href={`https://solscan.io/tx/${r.tx}`} target="_blank" rel="noopener">
                  {r.txShort}
                </a>
              </span>
              <span className="mono sm">
                {r.byHand} → {r.engine}
              </span>
              <span className="r">
                <Chip tone={r.match ? "green" : "ink"}>{r.match ? "Match" : "Differs"}</Chip>
              </span>
            </TableRow>
          ))}
        </div>
      </div>
      <div className="stack phone-only">
        {rows.map((r) => (
          <div key={r.id} className="stack g1 px-4 py-3 border-b border-line">
            <span className="row between g2 flex-nowrap items-start">
              <span className="h3">
                {r.id}: {r.label}
              </span>
              <Chip tone={r.match ? "green" : "ink"} className="shrink-0">
                {r.match ? "Match" : "Differs"}
              </Chip>
            </span>
            <span className="mono sm">
              {r.byHand} → {r.engine}
            </span>
            <a className="mono cap ink2" href={`https://solscan.io/tx/${r.tx}`} target="_blank" rel="noopener">
              {r.txShort}
            </a>
          </div>
        ))}
      </div>
      <p className="head sm ink3 border-b-0 border-t border-line">
        {rows.length} of {rows.length} shown. A match means within {tolerance} percentage points. A routed swap is compared on its swap cost.
      </p>
    </section>
  );
}
