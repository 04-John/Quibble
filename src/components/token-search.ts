import { ApiError, TokenSearchResponse, type TokenMatch } from "@/types/api";

/** The lookup's query length (SPEC 4.9 "Name lookup"): shorter or longer text is not sent. */
export const SEARCH_MIN = 2;
export const SEARCH_MAX = 64;

/** What the search box does with a lookup's answer (owner, 13 Dec 2026; lane A's contract). */
export type SearchOutcome =
  | { kind: "open"; mint: string }
  | { kind: "pick"; query: string; matches: TokenMatch[] }
  | { kind: "none"; query: string }
  | { kind: "error"; message: string };

export const searchHref = (q: string) => `/api/token-search?q=${encodeURIComponent(q)}`;
export const canSearch = (q: string) => q.length >= SEARCH_MIN && q.length <= SEARCH_MAX;

/** "No Solana token matches "{q}". Paste its mint instead." (lane A's suggested wording). */
export const noMatchText = (q: string) => `No Solana token matches “${q}”. Paste its mint instead.`;
export const SEARCH_ERROR = "The search could not be completed. Paste the token's mint instead.";

/**
 * GET /api/token-search's answer, read for the search box: a clear match opens its check at once, several
 * matches make a pick list, none says so; an error shows the route's own message (400, 429, 503).
 */
export function searchOutcome(status: number, body: unknown): SearchOutcome {
  if (status === 200) {
    const r = TokenSearchResponse.safeParse(body);
    if (!r.success) return { kind: "error", message: SEARCH_ERROR };
    if (r.data.match !== null) return { kind: "open", mint: r.data.match };
    return r.data.matches.length > 0 ? { kind: "pick", query: r.data.query, matches: r.data.matches } : { kind: "none", query: r.data.query };
  }
  const e = ApiError.safeParse(body);
  return { kind: "error", message: e.success ? e.data.message : SEARCH_ERROR };
}
