import { Chip } from "./Chip";
import { TableRow } from "./TableRow";
import { CONVENTION_MIN_BLOCKS, type ConventionNote, type ConventionRow } from "./validation-data";

const COLUMNS = "minmax(150px,1.4fr) 110px 64px 64px 96px 112px 112px 64px";

/**
 * Screen 15's fee-convention check (SPEC 4.2): in each pool with enough blocks, removing the fee should
 * close the gap between a small buy and a small sell in the same block. A pool where it does not is
 * marked Fail and the published finding is shown in full.
 */
export function FeeConvention({ rows, notes }: { rows: ConventionRow[]; notes: ConventionNote[] }) {
  return (
    <section className="card flush" aria-label="Fee convention">
      <div className="head stack g1">
        <h2 className="h2">Fee convention</h2>
        <span className="sm ink2">
          Every pool with an exact fee and at least {CONVENTION_MIN_BLOCKS} blocks holding a small buy and a small sell: {rows.length} pools. Removing the
          fee should close the buy/sell gap to about zero.
        </span>
      </div>
      <div className="scroll desk-only">
        <TableRow columns={COLUMNS} minWidth={780} head>
          <span className="label">Pool</span>
          <span>DEX</span>
          <span className="r">Fee</span>
          <span className="r">Blocks</span>
          <span className="r">Raw gap</span>
          <span className="r">From the fee</span>
          <span className="r">After the fee</span>
          <span className="r">Result</span>
        </TableRow>
        <div className="rows">
          {rows.map((r) => (
            <TableRow key={r.pool} columns={COLUMNS} minWidth={780}>
              <span className="h3 truncate" title={r.pool}>
                {r.name}
              </span>
              <span className="sm">{r.dex}</span>
              <span className="mono sm r">{r.fee}</span>
              <span className="mono sm r">{r.blocks}</span>
              <span className="mono sm r">{r.rawGap}</span>
              <span className="mono sm r">{r.expected}</span>
              <span className="mono sm r font-bold">{r.after}</span>
              <span className="r">
                <Chip tone={r.pass ? "green" : "ink"}>{r.pass ? "Pass" : "Fail"}</Chip>
              </span>
            </TableRow>
          ))}
        </div>
      </div>
      <div className="stack phone-only">
        {rows.map((r) => (
          <div key={r.pool} className="stack g1 px-4 py-3 border-b border-line">
            <span className="row between g2 flex-nowrap">
              <span className="h3">{r.name}</span>
              <Chip tone={r.pass ? "green" : "ink"} className="shrink-0">
                {r.pass ? "Pass" : "Fail"}
              </Chip>
            </span>
            <span className="cap ink2">
              {r.dex} · fee {r.fee} · {r.blocks} blocks
            </span>
            <span className="mono sm">
              Raw gap {r.rawGap} · from the fee {r.expected} · after the fee <b>{r.after}</b>
            </span>
          </div>
        ))}
      </div>
      {notes.map((n) => (
        <p key={n.pool} className="head border-b-0 border-t border-line">
          <span className="font-semibold">{n.lead} </span>
          {n.text}
        </p>
      ))}
    </section>
  );
}
