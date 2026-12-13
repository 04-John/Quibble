import type { PretradeResponse } from "@/types/api";
import { fmtCount } from "./format";
import { cheapestPool, headline, poolLabel } from "./pretrade-data";

/** Screen 12's headline (M10): the likely cost in USD in the pool with the lowest likely cost. */
export function PretradeHeadline({ res, name }: { res: PretradeResponse; name: string }) {
  const h = headline(res);
  const pool = cheapestPool(res.pools);
  const trade = `To ${res.side} $${fmtCount(res.sizeUsd)} of ${name}. An estimate, not a quote.`;
  if (h.kind === "none" || !pool) {
    return (
      <div className="stack g2">
        <span className="label">Likely cost</span>
        <span className="h1">No estimate at this size</span>
        <p className="ink2">No pool of {name} has both a known fee and enough trades in the last 24 hours to estimate it.</p>
      </div>
    );
  }
  return (
    <div className="stack g2">
      <span className="label">Likely cost in the cheapest pool</span>
      {h.kind === "range" && h.low !== h.high ? (
        <span>
          <span className="num-xl">{h.low}</span>
          <span className="num-xl ink3"> – {h.high}</span>
        </span>
      ) : h.kind === "range" ? (
        <span className="num-xl">{h.low}</span>
      ) : (
        <span className="num-xl">{h.value}</span>
      )}
      <p className="ink2">{trade}</p>
      <p className="sm ink2">
        In {poolLabel(pool, res.pools)}.
        {h.kind === "expected" && " Fee and expected impact only: under 20 similar trades in 24 hours to give a range."}
        {h.atLeast && " Its fee is a base fee and can be higher, so the cost can be too."}
      </p>
    </div>
  );
}
