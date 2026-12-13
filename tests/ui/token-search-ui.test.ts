// /check's name lookup (owner, 13 Dec 2026; SPEC 4.9 "Name lookup"): the real /api/token-search route and lane A's
// search code over CoinGecko's saved search responses (tests/fixtures/coingecko/search-pools-*.json, 13 Dec 2026),
// read by the search box. Only the database, the day's threshold and the network are stood in for.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => undefined }));
let savedOnly = false;
vi.mock("@/data/jobs", async (orig) => ({ ...(await orig<typeof import("@/data/jobs")>()), savedOnlyMode: async () => savedOnly }));
vi.mock("@/data/db", async (orig) => ({ ...(await orig<typeof import("@/data/db")>()), recordCalls: async () => undefined }));
let fixture = "wif";
vi.mock("@/data/coingecko", async (orig) => {
  const real = await orig<typeof import("@/data/coingecko")>();
  const raw = (name: string) => JSON.parse(readFileSync(`tests/fixtures/coingecko/search-pools-${name}.json`, "utf8"));
  return { ...real, coingecko: () => real.createClient({ apiKey: "test", fetch: (async () => new Response(JSON.stringify(raw(fixture).response))) as never, sleep: async () => undefined }) };
});

const { GET } = await import("@/app/api/token-search/route");
const { searchOutcome, noMatchText, canSearch } = await import("@/components/token-search");
const { LookupResult } = await import("@/components/LookupResult");
const { TokenPicker } = await import("@/components/TokenPicker");
const { SEARCHES_PER_MINUTE } = await import("@/data/token-search");

const WIF = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
let ip = 0;
/** One search through the real route, from a fresh connection unless one is given. */
const ask = async (name: string, q: string, from = `10.0.0.${++ip}`) => {
  fixture = name;
  const res = await GET(new Request(`http://localhost/api/token-search?q=${encodeURIComponent(q)}`, { headers: { "x-forwarded-for": from } }));
  return searchOutcome(res.status, await res.json());
};
const html = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/<!-- -->/g, "").replace(/&#x27;/g, "'");

beforeEach(() => {
  savedOnly = false;
});

describe("the search box reads the lookup (owner, 13 Dec 2026)", () => {
  it("a clear match opens its check at once: WIF and dogwifhat", async () => {
    expect(await ask("wif", "WIF")).toEqual({ kind: "open", mint: WIF });
    expect(await ask("dogwifhat", "dogwifhat")).toEqual({ kind: "open", mint: WIF });
  });

  it("several matches make a pick list that tells same-named tokens apart: bonk and jupiter", async () => {
    const bonk = await ask("bonk", "bonk");
    expect(bonk.kind).toBe("pick");
    if (bonk.kind !== "pick") return;
    expect(bonk.matches.slice(0, 2).map((m) => [m.symbol, m.shortMint])).toEqual([
      ["Bonk", "Bonk…hwWY"],
      ["Bonk", "DezX…B263"],
    ]);
    const out = html(createElement(LookupResult, { query: "bonk", outcome: bonk, onPick: () => {} }));
    expect(out).toContain("Tokens matching “bonk”");
    for (const m of bonk.matches) {
      expect(out).toContain(`data-mint="${m.mint}"`);
      expect(out).toContain(`${m.shortMint} · ${m.pools} pool${m.pools === 1 ? "" : "s"}`);
    }
    expect(out.match(/>Liquidity</g)?.length).toBe(bonk.matches.length);

    const jup = await ask("jupiter", "jupiter");
    expect(jup.kind).toBe("pick");
    if (jup.kind === "pick") expect(jup.matches.length).toBeGreaterThan(1);
  });

  it("nothing matched says so and points to the mint", async () => {
    const none = await ask("none", "zzqxv");
    expect(none).toEqual({ kind: "none", query: "zzqxv" });
    expect(html(createElement(LookupResult, { query: "zzqxv", outcome: none, onPick: () => {} }))).toContain(noMatchText("zzqxv"));
    expect(noMatchText("zzqxv")).toBe("No Solana token matches “zzqxv”. Paste its mint instead.");
  });

  it("errors show the route's own message: a one-letter query, past the minute's searches, past the day's allowance", async () => {
    expect(canSearch("a")).toBe(false); // the box does not send it; the route would refuse it
    const short = await ask("wif", "a");
    expect(short).toEqual({ kind: "error", message: "Type at least 2 characters of a token's name or symbol, or paste its mint." });

    const from = "10.9.9.9";
    const names = ["bonk", "jupiter", "none", "wif", "dogwifhat"];
    let last = await ask("wif", "q0", from);
    for (let i = 1; i <= SEARCHES_PER_MINUTE; i++) last = await ask(names[i % names.length], `q${i}`, from);
    expect(last).toEqual({ kind: "error", message: "Too many searches from this connection. Try again in a minute." });

    savedOnly = true;
    const paused = await ask("wif", "paused");
    expect(paused.kind).toBe("error");
    if (paused.kind === "error") expect(paused.message).toMatch(/^Today's data allowance is used up/);
    const out = html(createElement(LookupResult, { query: "paused", outcome: paused, onPick: () => {} }));
    expect(out).toContain('role="alert"');
  });

  it("while searching it says so; with any-token off the box never looks anything up", () => {
    expect(html(createElement(LookupResult, { query: "bonk", outcome: "searching", onPick: () => {} }))).toContain("Searching Solana tokens for “bonk”…");
    expect(html(createElement(TokenPicker, { cards: [], anyToken: false }))).not.toContain("Searching");
  });
});
