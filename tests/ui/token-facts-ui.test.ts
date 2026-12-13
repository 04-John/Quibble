// /check's token facts strip and each pool's largest size under 1% (owner, 13 Dec 2026). Facts from lane A's reader over
// real responses saved on 13 Dec 2026 (tests/fixtures/onchain/mint-parsed-*.json, tests/fixtures/coingecko/token-info-*.json);
// sizes from the any-token pre-trade over its saved inputs (tests/fixtures/api/pretrade-untracked-*.json).
import { readFileSync } from "node:fs";
import Decimal from "decimal.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { TokenFacts } from "@/types/api";

vi.mock("@/data/db", async (orig) => ({ ...(await orig<typeof import("@/data/db")>()), recordCalls: async () => undefined }));
vi.mock("next/navigation", () => ({ usePathname: () => "/check", useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => new URLSearchParams() }));
const { mintFacts, honeypotFact } = await import("@/data/token-facts");
const { fetchedPretradeBody } = await import("@/data/pretrade-fetch");
const { largestSizeUnder } = await import("@/engine/pretrade");
const { tokenFacts, TRANSFER_FEE_NOTE } = await import("@/components/token-facts");
const { TokenFactsStrip } = await import("@/components/TokenFactsStrip");
const { largestLine, poolRows, LARGEST_TEXT, SIZE_BAND_EDGES, bandEdgeOf } = await import("@/components/pretrade-data");
const { sizeBand } = await import("@/engine/indexday");
const { PoolTable } = await import("@/components/PoolTable");
const { PoolCards } = await import("@/components/PoolCards");

const raw = (dir: string, name: string) => JSON.parse(readFileSync(`tests/fixtures/${dir}/${name}.json`, "utf8"));
/** A token's facts as lane A's route builds them, read at the time the mint account was saved. */
function factsOf(name: string): TokenFacts {
  const m = raw("onchain", `mint-parsed-${name}`);
  const r = m.response.result;
  return {
    ...mintFacts({ slot: r.context.slot, value: r.value }),
    honeypot: honeypotFact(raw("coingecko", `token-info-${name}`).response.data.attributes.is_honeypot),
    readAt: Math.floor(Date.parse(m._meta.fetched_at) / 1000),
  };
}
const html = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/&#x27;/g, "'");
const factText = (f: TokenFacts) => tokenFacts(f).map((x) => `${x.label}: ${x.value}.${x.text ? ` ${x.text}` : ""}`);

describe("token facts, each as read and in plain words; unknown as unknown", () => {
  it("BONK and WIF: both authorities renounced, no transfer fee; no honeypot row, since CoinGecko does not say (owner, 13 Dec 2026)", () => {
    for (const t of ["bonk", "wif"]) {
      expect(factText(factsOf(t))).toEqual([
        "Mint authority: renounced. No one can mint more of this token.",
        "Freeze authority: renounced. No one can freeze token accounts.",
        "Transfer fee: none. Transfers of this token carry no fee.",
      ]);
    }
  });

  it("USDC: the owner's example wording for an active freeze authority", () => {
    const t = factText(factsOf("usdc"));
    expect(t[0]).toBe("Mint authority: active. The issuer can mint more of this token.");
    expect(t[1]).toBe("Freeze authority: active. The issuer can freeze token accounts.");
  });

  it("OPENAI (Token-2022, 100 bp): the owner's transfer fee sentence", () => {
    expect(factText(factsOf("openai"))[2]).toBe("Transfer fee: 1%. This token takes a 1% fee on every transfer. It is not included in the likely cost above.");
    expect(TRANSFER_FEE_NOTE(100)).toBe("This token takes a 1% fee on every transfer. It is not included in the likely cost above.");
  });

  it("an unread mint shows each fact as unknown, with nothing claimed beyond it; an unknown honeypot flag leaves its row out", () => {
    const unread = { ...mintFacts(null), honeypot: honeypotFact(undefined), readAt: factsOf("bonk").readAt };
    expect(factText(unread)).toEqual(["Mint authority: unknown.", "Freeze authority: unknown.", "Transfer fee: unknown."]);
  });

  it("the honeypot row shows only when CoinGecko says yes or no", () => {
    const f = factsOf("bonk");
    expect(factText({ ...f, honeypot: "no" })[3]).toBe("Honeypot flag: no. CoinGecko does not flag this token as a honeypot.");
    expect(factText({ ...f, honeypot: "yes" })[3]).toBe("Honeypot flag: yes. CoinGecko flags this token as a honeypot.");
    expect(factText(f).some((t) => t.startsWith("Honeypot"))).toBe(false);
  });

  it("the strip: labelled, dated, the facts read (three for OPENAI: CoinGecko gives no honeypot flag); never a verdict or a score", () => {
    const out = html(createElement(TokenFactsStrip, { facts: factsOf("openai") }));
    expect(out).toContain('aria-label="Token facts"');
    expect(out).toMatch(/Read \d+ \w+ 2026, \d\d:\d\d UTC/);
    expect(out.match(/data-fact="/g)?.length).toBe(3);
    expect(out).not.toContain("Honeypot");
    expect(out).toContain("<b class=\"font-semibold\">Freeze authority:</b> active.");
    expect(out).not.toMatch(/\b(safe|risky|risk|score|warning|danger|scam)\b/i);
  });

  it("sits under the likely cost it refers to, above the pool table, and only when the route sends facts", () => {
    const page = readFileSync("src/components/PretradeResult.tsx", "utf8");
    expect(page.indexOf("<PretradeHeadline")).toBeLessThan(page.indexOf("<TokenFactsStrip"));
    expect(page.indexOf("<TokenFactsStrip")).toBeLessThan(page.indexOf("<PoolTable"));
    expect(page).toContain("{res.tokenFacts && <TokenFactsStrip facts={res.tokenFacts} />}");
  });
});

describe("largest trade under 1% likely cost, per pool", () => {
  const body = (name: string) => {
    const f = raw("api", `pretrade-untracked-${name}`);
    return fetchedPretradeBody({ inputs: f.inputs, sizeUsd: f.body.sizeUsd, side: f.body.side, now: f.body.asOf });
  };

  it("the owner's wording, from the saved USELESS and SOLO inputs: stopped early, the fee at 1%, none", () => {
    // Changed by lane A (owner, 13 Dec 2026, evening): the size is capped at what the estimate covers and is shown
    // rounded down, so typing it into /check always gives an estimate at or under 1%. A band edge is now one cent
    // under it ($999.99, shown "$999"; it showed "$1,000", which is in the next band), and SOLO's second pool is capped
    // at $11.79, the largest size its estimate covers (it showed "at least $100").
    expect(body("fee").pools.map((p) => largestLine(p.largestUnder1Pct)?.text)).toEqual([
      // $999.99, one cent under the $1,000 band edge, reads as the edge (owner, 13 Dec 2026).
      "Under 1% for trades below $1,000. Too few larger trades to say more.",
      "Under 1% for trades below $1,000. Too few larger trades to say more.",
      "Under 1% up to at least $521. Too few larger trades to say more.",
    ]);
    const solo = body("nofee").pools.map((p) => largestLine(p.largestUnder1Pct));
    expect(solo.map((l) => l?.text)).toEqual(["None under 1%", "Under 1% up to at least $11.79. Too few larger trades to say more.", "Over 1% at any size (the pool fee alone is 1%)"]);
    expect(solo[0]?.why).toBe("This pool has no estimate."); // no_estimate: the fee is unknown
    expect(solo[2]?.why).toBeNull();
    expect(LARGEST_TEXT.none).toBe("None under 1%");
    expect(largestLine(null)).toBeNull(); // an answer from before the field
  });

  it("rounds the shown size down, never up (lane A, 13 Dec 2026)", () => {
    expect(largestLine({ kind: "up_to", sizeUsd: 1746.99, reason: null })?.text).toBe("Under 1% up to $1,746.");
    expect(largestLine({ kind: "at_least", sizeUsd: 99.99, reason: "band_data" })?.text).toBe("Under 1% for trades below $100. Too few larger trades to say more.");
  });

  it("a cap one cent under a band edge reads as the edge; any other amount stays exact (owner, 13 Dec 2026)", () => {
    // The edges are the engine's own: one cent under each is in a lower band than the edge itself.
    for (const edge of SIZE_BAND_EDGES) expect(sizeBand(edge - 0.01), String(edge)).not.toBe(sizeBand(edge));
    expect(largestLine({ kind: "at_least", sizeUsd: 9999.99, reason: "band_data" })?.text).toBe("Under 1% for trades below $10,000. Too few larger trades to say more.");
    expect(largestLine({ kind: "up_to", sizeUsd: 999.99, reason: null })?.text).toBe("Under 1% for trades below $1,000.");
    // Not an edge: the amount as before, rounded down.
    expect(bandEdgeOf(999.98)).toBeNull();
    expect(bandEdgeOf(1000)).toBeNull();
    expect(largestLine({ kind: "at_least", sizeUsd: 999.98, reason: "largest_trade" })?.text).toBe("Under 1% up to at least $999. Too few larger trades to say more.");
    // The number behind the line is untouched.
    const l = { kind: "at_least" as const, sizeUsd: 999.99, reason: "band_data" as const };
    largestLine(l);
    expect(l.sizeUsd).toBe(999.99);
  });

  it("up to $X, on lane A's hand-worked engine case (tests/engine/pretrade.test.ts)", () => {
    const m = (v: string) => new Decimal(v);
    const flat = (v: string) => ({ lt100: m(v), "100to1k": m(v), "1kto10k": m(v), gte10k: m(v) });
    const r = largestSizeUnder({ feePct: "0.25", k: "0.0001", bandMedians: flat("-0.05"), largestSeenUsd: "100000" });
    expect(r.kind).toBe("up_to");
    expect(largestLine({ kind: "up_to", sizeUsd: r.sizeUsd!.toNumber(), reason: null })).toEqual({ text: "Under 1% up to $8,000.", why: null });
  });

  it("shows under each pool's name in the desktop table and on the phone cards", () => {
    const rows = poolRows(body("nofee").pools);
    for (const el of [createElement(PoolTable, { rows, scale: 2, asOf: "x" }), createElement(PoolCards, { rows, scale: 2 })]) {
      const out = html(el);
      expect(out.match(/data-largest=""/g)?.length).toBe(3);
      expect(out).toContain('title="This pool has no estimate.">None under 1%<');
      expect(out).toContain(">Over 1% at any size (the pool fee alone is 1%)<");
    }
  });
});
