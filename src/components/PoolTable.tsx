import { fmtCount } from "./format";
import { PARTIAL_TRADES, type PoolRow } from "./pretrade-data";
import { TableRow } from "./TableRow";

const COLUMNS = "minmax(210px,1.5fr) 96px 76px 68px minmax(160px,1.5fr) 104px 72px";
const MIN_WIDTH = 860;

/** A pool's figure cell, or a dash when the pool has none. */
const Cell = ({ text, sub }: { text: string | null; sub?: string | null }) => (
  <span className="stack r">
    <span className="mono sm ink2">{text ?? "–"}</span>
    {sub && <span className="cap ink3">{sub}</span>}
  </span>
);

/**
 * Screen 12's "Likely cost by pool" (desktop): each pool's liquidity with its snapshot age, fee, expected
 * impact at the size, the likely total as a bar on a 0% to {scale}% axis, the range and its trades in the
 * last 24 hours. The pool with the lowest likely cost is washed and its bar green.
 */
export function PoolTable({ rows, scale, asOf }: { rows: PoolRow[]; scale: number; asOf: string }) {
  return (
    <section className="card flush desk-only" aria-label="Likely cost by pool">
      <div className="head row between g3">
        <h2 className="h2">Likely cost by pool</h2>
        <span className="sm ink2">From the last 24 hours of trades, to {asOf}</span>
      </div>
      <div className="scroll">
        <TableRow columns={COLUMNS} minWidth={MIN_WIDTH} head>
          <span className="label">Pool</span>
          <span className="r">Liquidity</span>
          <span className="r">Fee</span>
          <span className="r">Impact</span>
          <span>Likely total, 0% to {scale}%</span>
          <span className="r">Range</span>
          <span className="r">Trades</span>
        </TableRow>
        <div className="rows">
          {rows.map((r) => (
            <TableRow key={r.address} columns={COLUMNS} minWidth={MIN_WIDTH} selected={r.cheapest} className="py-2">
              <span className="stack min-w-0">
                <span className="h3" title={r.address}>
                  {r.label}
                </span>
                {r.tags.length > 0 && (
                  <span className="cap">
                    {r.tags.map((t, i) => (
                      <span key={t} className={t === "Lowest likely cost" ? "sig" : "ink3"}>
                        {i > 0 && " · "}
                        {t}
                      </span>
                    ))}
                  </span>
                )}
                {r.note && <span className="cap ink2">{r.note}</span>}
                {r.partialTrades && <span className="cap ink2">{PARTIAL_TRADES}</span>}
              </span>
              <Cell text={r.liquidity} sub={r.age} />
              <Cell text={r.fee} sub={r.feeAtLeast ? "at least" : null} />
              <Cell text={r.impact} />
              {r.bar ? (
                <span className="bar range" aria-hidden="true">
                  <i className={r.cheapest ? "sig" : undefined} style={{ left: `${r.bar.left}%`, width: `${r.bar.width}%` }} />
                </span>
              ) : (
                <span className="sm ink2" data-reason="">{r.reason}</span>
              )}
              <span className="mono sm r">{r.range ?? "–"}</span>
              <span className="mono sm r ink2">{fmtCount(r.trades)}</span>
            </TableRow>
          ))}
        </div>
      </div>
      <p className="head sm ink3 border-b-0 border-t border-line">
        Range = pool fee + expected impact of this size + the middle half of what similar trades paid beyond that. &ldquo;At least&rdquo; marks a
        base fee the pool can raise. The estimate is the same for buys and sells: the impact is fitted over both.
      </p>
    </section>
  );
}
