// The 390px sweep (owner, 13 Dec 2026): lines that wrapped badly on phones now break only between their parts.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { IndexResponse } from "@/types/api";

vi.mock("next/navigation", () => ({ usePathname: () => "/costs", useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => new URLSearchParams() }));
const { latestDate, tokenItems } = await import("@/components/index-data");
const { TokenTable } = await import("@/components/TokenTable");
const { ExecutionIndex } = await import("@/components/ExecutionIndex");

const index = IndexResponse.parse((JSON.parse(readFileSync("tests/fixtures/api/index-all-7d.json", "utf8")) as { body: unknown }).body);
const NOWRAP = '<span class="whitespace-nowrap">';

describe("phone wraps", () => {
  it("/costs tracked tokens: each part of a token's line stays whole (\"354 trades\" never splits)", () => {
    const date = latestDate(index)!;
    const tokens = tokenItems(index, date);
    const html = renderToStaticMarkup(createElement(TokenTable, { tokens, date }));
    const t = tokens[0];
    expect(html).toContain(`${NOWRAP}${t.trades.toLocaleString("en-US")} trades`);
    expect(html).toContain(`${NOWRAP}${t.pools} ${t.pools === 1 ? "pool" : "pools"}</span>`);
  });

  it("/costs: the unexplained line keeps \"graded C or worse\" with its share", () => {
    const html = renderToStaticMarkup(createElement(ExecutionIndex, { index }));
    expect(html).toMatch(new RegExp(`${NOWRAP}[^<]+ graded C or worse</span>`));
    expect(html).not.toMatch(/ · [^<]* graded C or worse/);
  });

  it("Method: the cost parts' labels stay on one line and their values align right when they wrap", () => {
    const page = readFileSync("src/app/method/page.tsx", "utf8");
    for (const label of ["Pool fee", "Expected impact", "Unexplained"]) {
      expect(page).toMatch(new RegExp(`whitespace-nowrap">\\s*<span className="sw k-\\w+" />\\s*${label}\\s*</span>`));
    }
    expect(page.match(/<span className="text-right">/g)?.length).toBeGreaterThanOrEqual(3);
  });
});
