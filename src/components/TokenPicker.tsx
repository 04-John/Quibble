"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { PRODUCT_NAME } from "@/lib/brand";
import { isSolanaAddress } from "./address";
import { LookupResult } from "./LookupResult";
import { canSearch, SEARCH_ERROR, searchHref, searchOutcome, type SearchOutcome } from "./token-search";
import { CheckSkeleton } from "./CheckSkeleton";
import { fmtCount, fmtShortTime } from "./format";
import { LinkPending } from "./LinkPending";
import { checkHref, searchTokens, type TokenCard } from "./pretrade-data";

/** Cards shown before "Show all". */
const FIRST_CARDS = 10;

/**
 * Screen 11 Pick a token (M9 at phone width): a search over the tracked tokens by symbol or mint, and the
 * tracked tokens busiest first with their pools, liquidity (dated by its snapshot) and median total cost.
 * "Check" opens a pasted mint, or the only token matching the text. From the click until the check's
 * page arrives, screen 23's skeleton replaces the list (the list stays mounted, hidden, so its links can
 * report when the navigation ends).
 */
/** Screen 11's note, as drawn, restored when any-token pre-trade is on (owner, 12 Dec 2026, late night). */
export const UNTRACKED_NOTE =
  "A token that is not tracked can still be checked. The first check takes longer, because its recent trades are fetched on request.";

/** Screen 11's intro, second sentence, when any-token pre-trade is on (owner, 13 Dec 2026). */
export const ANY_TOKEN_INTRO = "Any Solana token: type its name or paste its mint.";

export function TokenPicker({ cards, anyToken = false }: { cards: TokenCard[] | null; anyToken?: boolean }) {
  const router = useRouter();
  const id = useId();
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const [linkPending, setLinkPending] = useState(false);
  const [pushing, startPush] = useTransition();
  const going = linkPending || pushing;
  const [pendingMint, setPendingMint] = useState<string | null>(null);
  const open = (mint: string) => {
    setPendingMint(mint);
    startPush(() => router.push(checkHref(mint)));
  };
  // A pasted mint missing from the tracked list (and the list read): its first check fetches its trades.
  const fetching = anyToken && pushing && pendingMint !== null && cards !== null && !cards.some((c) => c.mint === pendingMint);
  const matches = cards ? searchTokens(cards, query) : [];
  const searching = query.trim() !== "";
  const shown = all || searching ? matches : matches.slice(0, FIRST_CARDS);

  // Name lookup (owner, 13 Dec 2026): with any-token on, a name no tracked token matches is looked up.
  // Shown only while the box still holds the query it answers.
  const [lookup, setLookup] = useState<{ query: string; outcome: "searching" | SearchOutcome } | null>(null);
  const search = async (q: string) => {
    setLookup({ query: q, outcome: "searching" });
    try {
      const res = await fetch(searchHref(q), { cache: "no-store" });
      const outcome = searchOutcome(res.status, await res.json().catch(() => null));
      setLookup({ query: q, outcome });
      if (outcome.kind === "open") open(outcome.mint);
    } catch {
      setLookup({ query: q, outcome: { kind: "error", message: SEARCH_ERROR } });
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (isSolanaAddress(q)) return open(q);
    if (matches.length === 1) return open(matches[0].mint);
    if (anyToken && matches.length === 0 && canSearch(q)) void search(q);
  };
  const lookupFor = lookup !== null && lookup.query === query.trim() ? lookup : null;
  const pools = (n: number) => `${fmtCount(n)} ${n === 1 ? "pool" : "pools"}`;

  return (
    <>
      {going && <CheckSkeleton bare fetching={fetching} />}
      <main
        className={`wrap stack g10 pt24 pb16 enter max-sm:gap-4 max-sm:pt-2 ${going ? "hidden" : ""}`}
      >
        <div className="stack g6 max-sm:gap-3">
          <span className="label">Pre-trade check</span>
          <h1 className="title max-w-[760px]">
            What will this trade cost before you make it?
          </h1>
          <p className="lg ink2 max-w-[760px]">
            Pick a token and a size. See the likely cost in each of its pools,
            from what similar trades paid in the last 24 hours.
            {anyToken && ` ${ANY_TOKEN_INTRO}`}
          </p>
          <form
            onSubmit={submit}
            className="row g2 max-sm:flex-col max-sm:items-stretch"
            role="search"
          >
            <label htmlFor={id} className="sr-only">
              Token name or mint address
            </label>
            <div className="grow min-w-[240px] max-sm:min-w-0">
              <input
                id={id}
                className="input"
                placeholder="Token name or mint address"
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <button type="submit" className="btn pri big max-sm:w-full">
              Check
            </button>
          </form>
          {lookupFor && <LookupResult query={lookupFor.query} outcome={lookupFor.outcome} onPick={open} />}
        </div>

        <section className="stack g5 max-sm:gap-3" aria-label="Tracked tokens">
          <div className="row between g3">
            <h2 className="h1 desk-only">Tracked tokens</h2>
            <h2 className="label phone-only">Tracked tokens</h2>
            {cards && (
              <span className="sm ink2">
                {searching
                  ? `${fmtCount(matches.length)} of ${fmtCount(cards.length)}`
                  : `${fmtCount(cards.length)} tokens · busiest first`}
              </span>
            )}
          </div>
          {!cards && (
            <p className="card ink2">
              The token list could not be read. A mint address can still be
              checked above.
            </p>
          )}
          {cards && searching && matches.length === 0 && !lookupFor && (
            <p className="card ink2">
              No tracked token matches &ldquo;{query.trim()}&rdquo;.{" "}
              {isSolanaAddress(query.trim())
                ? "Press Check to try the mint."
                : anyToken && canSearch(query.trim())
                  ? "Press Check to search every Solana token."
                  : "Try its symbol or paste its mint."}
            </p>
          )}

          <div className="grid4 g3 rows desk-only">
            {shown.map((c) => (
              <Link
                key={c.mint}
                href={checkHref(c.mint)}
                className="card hov stack g3"
              >
                <LinkPending onPending={setLinkPending} />
                <span className="row between g2">
                  <span className="h2 truncate">{c.name}</span>
                  <span className="label shrink-0">{pools(c.pools)}</span>
                </span>
                <span className="stack">
                  <span className="kv">
                    <span>Liquidity</span>
                    <i />
                    <span>{c.liquidity ?? "Not recorded"}</span>
                  </span>
                  <span className="kv">
                    <span>Median total</span>
                    <i />
                    <span>{c.total ?? "Not recorded"}</span>
                  </span>
                </span>
                {c.liquidityAt !== null && (
                  <span className="cap ink3">
                    Liquidity at {fmtShortTime(c.liquidityAt)} UTC
                  </span>
                )}
              </Link>
            ))}
          </div>

          <div className="stack phone-only">
            <div className="rows">
              {shown.map((c) => (
                <Link key={c.mint} href={checkHref(c.mint)} className="mrow">
                  <LinkPending onPending={setLinkPending} />
                  <span className="stack grow min-w-0">
                    <span className="h3 truncate">{c.name}</span>
                    <span className="mono cap ink2">
                      {pools(c.pools)}
                      {c.liquidity && ` · ${c.liquidity}`}
                      {c.liquidityAt !== null &&
                        ` · ${fmtShortTime(c.liquidityAt)}`}
                    </span>
                  </span>
                  <span className="mono sm">{c.total ?? "–"}</span>
                </Link>
              ))}
            </div>
            <span className="cap ink3">
              The figure is each token&apos;s median total cost on its latest
              day in the index. Liquidity times are UTC.
            </span>
          </div>

          {cards && !all && !searching && matches.length > FIRST_CARDS && (
            <button
              type="button"
              className="link self-start"
              onClick={() => setAll(true)}
            >
              Show all {fmtCount(matches.length)} tokens
            </button>
          )}
          <Link href="/costs" className="link self-start">
            See every tracked token in the index
          </Link>
        </section>

        <p className="card ink2">
          {anyToken
            ? UNTRACKED_NOTE
            : `Only tracked tokens can be checked: the estimate comes from the trades ${PRODUCT_NAME} collects in each token's pools.`}
        </p>
      </main>
    </>
  );
}
