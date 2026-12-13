import { noMatchText, type SearchOutcome } from "./token-search";
import { TokenMatches } from "./TokenMatches";

/** The name lookup's state under the search box: searching, the pick list, nothing found, or the route's error. */
export function LookupResult({ query, outcome, onPick }: { query: string; outcome: "searching" | SearchOutcome; onPick: (mint: string) => void }) {
  if (outcome === "searching") {
    return (
      <p className="card ink2" role="status">
        Searching Solana tokens for &ldquo;{query}&rdquo;…
      </p>
    );
  }
  switch (outcome.kind) {
    case "pick":
      return <TokenMatches query={outcome.query} matches={outcome.matches} onPick={onPick} />;
    case "none":
      return (
        <p className="card ink2" role="status">
          {noMatchText(outcome.query)}
        </p>
      );
    case "error":
      return (
        <p className="card ink2" role="alert">
          {outcome.message}
        </p>
      );
    case "open":
      return null; // the check is opening
  }
}
