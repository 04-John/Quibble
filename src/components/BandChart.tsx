import { fmtCount } from "./format";
import type { BandBar } from "./pretrade-data";

/**
 * Screen 12's "Total cost by trade size" (owner, 12 Dec 2026): one bar per size band, its most recent day
 * in the last 7 with at least 20 trades, in bp, with that day and its trades. Bands without such a day are
 * left out; with none, a sentence instead of the chart.
 */
export function BandChart({ bars, name }: { bars: BandBar[]; name: string }) {
  return (
    <section className="main card stack g5" aria-label="Total cost by trade size">
      <div className="row between g2">
        <h2 className="h2">Total cost by trade size</h2>
        <span className="sm ink2">All {name} pools, last 7 days</span>
      </div>
      {bars.length === 0 ? (
        <p className="ink2">Not enough similar trades in the last 7 days</p>
      ) : (
        <div className="stack g4">
          {bars.map((b) => (
            <div key={b.band} className="stack g2">
              <div className="row between g2">
                <span>{b.label}</span>
                <span className="mono font-bold">{b.text}</span>
              </div>
              <span className="bar">
                <i style={{ width: `${b.width}%` }} />
              </span>
              <span className="cap ink2">
                {b.dateText} · {fmtCount(b.trades)} trades
              </span>
            </div>
          ))}
        </div>
      )}
      <p className="sm ink2">Median total cost per trade, each band on its latest day with 20 or more trades. Bands with fewer are left out.</p>
    </section>
  );
}
