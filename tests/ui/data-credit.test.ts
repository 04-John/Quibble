import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AuditResponse, IndexResponse, PretradeResponse } from "@/types/api";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => new URLSearchParams() }));

const { DataCredit, DATA_CREDIT, GECKOTERMINAL_URL } = await import("@/components/DataCredit");
const { WalletReport } = await import("@/components/WalletReport");
const { ExecutionIndex } = await import("@/components/ExecutionIndex");
const { PretradeResult } = await import("@/components/PretradeResult");
const { Footer } = await import("@/components/Footer");

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el).replace(/<!-- -->/g, "");
const body = (p: string) => (JSON.parse(readFileSync(p, "utf8")) as { body: unknown }).body;
const credits = (out: string) => out.match(/data-credit=""/g)?.length ?? 0;

// CoinGecko's attribution guide: the credit close to where the data is displayed (owner, 12 Dec 2026, night).
describe("GeckoTerminal credit directly under the main data block", () => {
  it("is the guide's wording, linked to GeckoTerminal, with no partnership wording", () => {
    const out = html(createElement(DataCredit));
    expect(DATA_CREDIT).toBe("On-chain data provided by GeckoTerminal");
    expect(GECKOTERMINAL_URL).toBe("https://www.geckoterminal.com");
    expect(out).toContain(`href="https://www.geckoterminal.com"`);
    expect(out).toContain(`>On-chain data provided by GeckoTerminal</a>`);
    expect(out).not.toMatch(/partner|official|endorse|in association|sponsored/i);
  });

  it("wallet report: once, right after the hero", () => {
    const audit = AuditResponse.parse(body("tests/fixtures/ui/sample-poor.json"));
    const out = html(createElement(WalletReport, { audit, csvExport: false }));
    expect(credits(out)).toBe(1);
    // The hero is the dark summary card; nothing but the credit sits between it and the phone cards.
    expect(out).toMatch(/<p class="cap ink3" data-credit=""><a [^>]*>On-chain data provided by GeckoTerminal<\/a><\/p><div class="row g3 flex-nowrap items-stretch phone-only">/);
  });

  it("/costs: once, right after the three group cards and before the token table", () => {
    const index = IndexResponse.parse(body("tests/fixtures/api/index-all-7d.json"));
    const out = html(createElement(ExecutionIndex, { index }));
    expect(credits(out)).toBe(1);
    expect(out.indexOf("data-credit")).toBeGreaterThan(out.lastIndexOf("By trade size"));
    expect(out.indexOf("data-credit")).toBeLessThan(out.indexOf("Tracked tokens"));
  });

  it("/check/[mint]: once, right after the pool table and cards", () => {
    for (const f of ["busy-sol", "thin-peaq-20k-buy"]) {
      const res = PretradeResponse.parse(body(`tests/fixtures/api/pretrade-${f}.json`));
      const out = html(createElement(PretradeResult, { res }));
      expect(credits(out)).toBe(1);
      expect(out.indexOf("data-credit")).toBeGreaterThan(out.lastIndexOf("</table>"));
    }
  });

  it("swap evidence: once, at the end of the main column, after every leg's evidence", () => {
    const src = readFileSync("src/components/SwapEvidence.tsx", "utf8");
    expect(src.match(/<DataCredit \/>/g)?.length).toBe(1);
    // The network fee card (owner, 13 Dec 2026) is data too: the credit stays under it, at the end of the column.
    expect(src).toMatch(/<LegEvidence[\s\S]*?\)\)\}\s*(<NetworkFees signature=\{signature\} \/>\s*)?<DataCredit \/>\s*<\/div>\s*<aside/);
  });

  it("the footer keeps both attribution lines as they were", () => {
    const out = html(createElement(Footer));
    expect(out).toContain(">On-chain data provided by GeckoTerminal</a>");
    expect(out).toContain('href="https://www.coingecko.com/en/api/"');
    expect(credits(out)).toBe(0);
  });
});
