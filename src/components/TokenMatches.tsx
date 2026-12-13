import type { TokenMatch } from "@/types/api";
import { fmtCount } from "./format";
import { fmtLiquidity } from "./pretrade-data";

/**
 * The name lookup's pick list (owner, 13 Dec 2026): up to five Solana tokens matching the query, by
 * liquidity in their matching pools, each with its symbol, name and short mint so tokens of one name
 * can be told apart. Picking one opens its check.
 */
export function TokenMatches({ query, matches, onPick }: { query: string; matches: TokenMatch[]; onPick: (mint: string) => void }) {
  return (
    <section className="card flush" aria-label="Matching tokens">
      <div className="head row between g3">
        <h2 className="h3">Tokens matching &ldquo;{query}&rdquo;</h2>
        <span className="sm ink2">Pick one to check</span>
      </div>
      <div className="rows">
        {matches.map((m) => (
          <button
            key={m.mint}
            type="button"
            className="tr hov w-full py-2 text-left"
            style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}
            onClick={() => onPick(m.mint)}
            data-mint={m.mint}
          >
            <span className="stack grow min-w-0">
              <span className="row g2 flex-nowrap min-w-0">
                <span className="h3 truncate">{m.symbol ?? m.name ?? m.shortMint}</span>
                {m.name && m.symbol && <span className="sm ink2 truncate">{m.name}</span>}
              </span>
              <span className="mono cap ink2">
                {m.shortMint} · {fmtCount(m.pools)} {m.pools === 1 ? "pool" : "pools"}
              </span>
            </span>
            <span className="stack r shrink-0">
              <span className="mono sm">{fmtLiquidity(m.liquidityUsd)}</span>
              <span className="cap ink3">Liquidity</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
