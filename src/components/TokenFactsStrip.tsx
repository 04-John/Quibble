import type { TokenFacts } from "@/types/api";
import { fmtDayTime } from "./format";
import { TOKEN_FACTS, tokenFacts } from "./token-facts";

/**
 * The /check result's "Token facts" strip (owner, 13 Dec 2026): mint authority, freeze authority, transfer fee and
 * CoinGecko's honeypot flag, each as read and in plain words, "Unknown" when unknown. Facts, never a verdict or a
 * score. A transfer fee says it is not in the likely cost above.
 */
export function TokenFactsStrip({ facts }: { facts: TokenFacts }) {
  return (
    <section className="card stack g4" aria-label={TOKEN_FACTS}>
      <div className="row between g2">
        <span className="label">{TOKEN_FACTS}</span>
        <span className="cap ink3">Read {fmtDayTime(facts.readAt)}</span>
      </div>
      <div className="grid4 g5 max-sm:gap-3">
        {tokenFacts(facts).map((f) => (
          <p key={f.key} className="stack g1" data-fact={f.key}>
            <span className="sm">
              <b className="font-semibold">{f.label}:</b> {f.value}.
            </span>
            {f.text && <span className="sm ink2">{f.text}</span>}
          </p>
        ))}
      </div>
    </section>
  );
}
