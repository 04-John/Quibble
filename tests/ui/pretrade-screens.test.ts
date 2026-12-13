import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { IndexResponse, PretradeResponse } from "@/types/api";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }) }));

const { PretradeResult } = await import("@/components/PretradeResult");
const { PretradeMissing } = await import("@/components/PretradeMissing");
const { TokenPicker } = await import("@/components/TokenPicker");
const { tokenCards, READ_TEMPLATES } = await import("@/components/pretrade-data");

// Lane A's real responses from the deployed site (tests/fixtures/api).
const load = (name: string) => PretradeResponse.parse((JSON.parse(readFileSync(`tests/fixtures/api/pretrade-${name}.json`, "utf8")) as { body: unknown }).body);
const html = (res: PretradeResponse) => renderToStaticMarkup(createElement(PretradeResult, { res })).replace(/<!-- -->/g, "");

describe("screen 12 and M10 (SPEC 4.9; owner, 12 Dec 2026)", () => {
  it("shows the read card only when a template holds", () => {
    expect(html(load("busy-sol"))).toContain("How to read this");
    expect(html(load("thin-peaq"))).not.toContain("How to read this");
    expect(html(load("busy-sol-4k-buy"))).toContain(READ_TEMPLATES.rough().replace(/'/g, "&#x27;"));
    // No range on screen: no "these ranges are rough", and with no other line the card hides (owner with lane A, 13 Dec 2026).
    expect(html(load("thin-peaq-20k-buy"))).not.toContain("these ranges are rough");
    expect(html(load("untracked-nofee"))).not.toContain("How to read this");
  });

  it("tags the cheapest and the deepest pool, with each pool's liquidity age", () => {
    const page = html(load("busy-sol"));
    expect(page).toContain("Lowest likely cost");
    expect(page).toContain("Deepest pool");
    expect(page).toContain("57 min old");
    expect(page).toContain("To buy $1,000 of SOL. An estimate, not a quote.");
  });

  it("says when a band chart has nothing to show, and shows no Jupiter hand-off while its flag is off", () => {
    const res = load("thin-peaq");
    expect(html({ ...res, bands: [] })).toContain("Not enough similar trades in the last 7 days");
    expect(html(res)).not.toContain("Jupiter");
  });

  it("the untracked token's state says only tracked tokens can be checked", () => {
    const page = renderToStaticMarkup(createElement(PretradeMissing, { mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", read: { kind: "not_found", message: null } }));
    expect(page).toContain("quibble does not track a pool for this token.");
    expect(page).not.toMatch(/fetched on request|can still be checked/);
  });
});

describe("screen 11 and M9", () => {
  const index = IndexResponse.parse((JSON.parse(readFileSync("tests/fixtures/api/index-all-7d.json", "utf8")) as { body: unknown }).body);

  it("lists the busiest tracked tokens, each opening its check", () => {
    const page = renderToStaticMarkup(createElement(TokenPicker, { cards: tokenCards(index.tokens) }));
    expect(page).toContain(`href="/check/${index.tokens[0].mint}?size=1000&amp;side=buy"`);
    expect(page).toContain(`Show all ${index.tokens.length} tokens`);
  });

  it("still offers the mint search when the list cannot be read", () => {
    expect(renderToStaticMarkup(createElement(TokenPicker, { cards: null }))).toContain("The token list could not be read");
  });
});
