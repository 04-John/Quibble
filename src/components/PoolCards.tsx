import { FETCHED_ON_REQUEST, PARTIAL_TRADES, type PoolRow } from "./pretrade-data";

/** Screen M10's pools as cards: name and tag, the range bar, the range, liquidity and trades. */
export function PoolCards({ rows, scale }: { rows: PoolRow[]; scale: number }) {
  return (
    <section className="stack g3 phone-only" aria-label="Likely cost by pool">
      <div className="stack g3 rows">
        {rows.map((r) => (
          <div key={r.address} className="card stack g3">
            <div className="row between g2 flex-nowrap">
              <span className="h3 min-w-0">{r.label}</span>
              {r.cheapest ? <span className="tag sig shrink-0">Lowest</span> : r.tags.includes("Deepest pool") && <span className="cap ink3 shrink-0">Deepest</span>}
            </div>
            {r.tags.includes(FETCHED_ON_REQUEST) && <span className="cap ink3 -mt-2">{FETCHED_ON_REQUEST}</span>}
            {r.bar ? (
              <span className="bar range" aria-hidden="true">
                <i className={r.cheapest ? "sig" : undefined} style={{ left: `${r.bar.left}%`, width: `${r.bar.width}%` }} />
              </span>
            ) : (
              <span className="sm ink2" data-reason="">{r.reason}</span>
            )}
            <div className="row between g2">
              <span className="mono">{r.range ?? "–"}</span>
              <span className="mono cap ink2">
                {r.liquidity ?? "–"} · {r.tradesText} trades
              </span>
            </div>
            {r.largeTrades && (
              <span className="cap ink3 r" data-large="">
                {r.largeTrades}
              </span>
            )}
            {r.note && <span className="cap ink2">{r.note}</span>}
            {r.partialTrades && <span className="cap ink2">{PARTIAL_TRADES}</span>}
            {r.largest && (
              <span className="cap ink2" data-largest="" title={r.largest.why ?? undefined}>
                {r.largest.text}
              </span>
            )}
            {r.fee && (
              <span className="cap ink2">
                Fee {r.feeAtLeast ? "at least " : ""}
                {r.fee} · impact {r.impact ?? "–"}
                {r.age && ` · liquidity ${r.age}`}
              </span>
            )}
          </div>
        ))}
      </div>
      <span className="cap ink3">
        {rows.some((r) => r.bar) && `Bars run from 0% to ${scale}%. `}The estimate is the same for buys and sells.
      </span>
    </section>
  );
}
