import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ApiError, PretradeResponse } from "@/types/api";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => new URLSearchParams() }));

const { PretradeResult } = await import("@/components/PretradeResult");
const { PretradeMissing } = await import("@/components/PretradeMissing");
const { poolRows, fmtRange, FEE_UNVERIFIED, LARGE_TRADES, tradesText } = await import("@/components/pretrade-data");
const { pretradeLead } = await import("@/components/leads");

// Lane A's live checks at $1,000 buy with any-token pre-trade on (run 49071147408, 13 Dec 2026).
const NAMES = ["stacymas", "claudia", "melania", "ray", "openai", "mu", "trump", "antfun", "weth", "nopools", "sol", "mew"] as const;
type Saved = { _meta: { status: number }; body: unknown };
const saved = (n: string) => JSON.parse(readFileSync(`tests/fixtures/api/pretrade-live-${n}-1000-buy.json`, "utf8")) as Saved;
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el).replace(/<!-- -->/g, "").replace(/&#x27;/g, "'");
const res = (n: string) => PretradeResponse.parse(saved(n).body);
const ok = NAMES.filter((n) => saved(n)._meta.status === 200);

describe("the 12 live pre-trade pages read plainly (lane A's run, 13 Dec 2026)", () => {
  it("every pool shows either a figure or the reason it has none, and nothing reads as a broken value", () => {
    expect(ok.length).toBe(11);
    for (const n of ok) {
      const r = res(n);
      for (const row of poolRows(r.pools)) expect(row.range !== null || row.reason !== null).toBe(true);
      const out = html(createElement(PretradeResult, { res: r }));
      expect(out).not.toMatch(/NaN|undefined|null|Infinity/);
    }
  });

  it('a capped trade count reads "3,000+", an exact one without "+"', () => {
    let capped = 0;
    for (const n of ok) {
      for (const [i, p] of res(n).pools.entries()) {
        const row = poolRows(res(n).pools)[i];
        expect(row.tradesText.endsWith("+")).toBe(!p.tradesComplete);
        if (!p.tradesComplete) expect(row.tradesText).toBe("3,000+");
        expect(row.largeTrades).toBeNull(); // run 49071147408 predates the extra page
        if (!p.tradesComplete) capped++;
      }
    }
    expect(capped).toBe(6); // CLAUDIA PumpSwap, OPENAI CLMM and Meteora SOL, ANTFUN USDT, WETH SOL and USDC
    const weth = html(createElement(PretradeResult, { res: res("weth") }));
    expect(weth).toContain(">3,000+<");
    expect(weth).toContain("104px 72px;min-width:898px"); // no note: the usual Trades column
  });

  it("a range whose ends read the same is one figure (MU), in the table, the headline and the first line", () => {
    const mu = res("mu");
    expect(fmtRange(0.2, 0.2004)).toBe("0.20%");
    expect(fmtRange(0.09, 0.18)).toBe("0.09–0.18%");
    const lead = pretradeLead(mu, "MU")!;
    expect(lead).not.toMatch(/\$([\d.]+)–\$\1\b/);
    const out = html(createElement(PretradeResult, { res: mu }));
    expect(out).not.toMatch(/([\d.]+)–\1%/);
    expect(out).not.toMatch(/\$([\d.]+)<\/span><span class="num-xl ink3"> – \$\1</);
  });

  it('one pool reads "its last 24 hours" (Stacymas); an all-unverified token says why (OPENAI)', () => {
    const stacy = html(createElement(PretradeResult, { res: res("stacymas") }));
    expect(stacy).toContain("Not tracked: 1 pool and its last 24 hours of trades fetched at ");
    expect(stacy).not.toContain("Bars run from"); // no bars on screen
    const openai = html(createElement(PretradeResult, { res: res("openai") }));
    expect(openai.match(new RegExp(`data-reason="">${FEE_UNVERIFIED.replace(/[()]/g, "\\$&")}<`, "g"))?.length).toBe(2 * 3);
    expect(FEE_UNVERIFIED).toBe("Fee unverified (transfer-fee token): not estimated");
  });

  it("the mint with no pools shows the route's sentence; the tracked tokens keep their 7-day chart", () => {
    const none = ApiError.parse(saved("nopools").body);
    const out = html(createElement(PretradeMissing, { mint: "11111111111111111111111111111111", read: { kind: "not_found", message: none.message }, anyToken: true }));
    expect(out).toContain(">No pool for this token was found on Solana.<");
    for (const n of ["sol", "mew"]) {
      const page = html(createElement(PretradeResult, { res: res(n) }));
      expect(page).toMatch(/\d tracked pools?/);
      expect(page).toContain("Total cost by trade size");
    }
  });
});

describe("a capped pool with larger trades added (lane A, 13 Dec 2026, run 49074279154)", () => {
  it("a capped count is a rounded-down floor; an exact one is shown as it is (owner, 13 Dec 2026)", () => {
    expect(tradesText(3007, false)).toBe("3,000+");
    expect(tradesText(3000, false)).toBe("3,000+");
    expect(tradesText(3007, true)).toBe("3,007");
    expect(tradesText(2043, true)).toBe("2,043");
    expect(LARGE_TRADES(8)).toBe("includes 8 larger trades from earlier in the 24 hours");
    expect(LARGE_TRADES(1)).toBe("includes 1 larger trade from earlier in the 24 hours");
  });

  it('WETH/SOL on Orca: 3,007 trades with 8 larger ones added, still incomplete, reads "3,000+" with the note under it', () => {
    for (const size of ["1000", "10000"]) {
      const r = PretradeResponse.parse((JSON.parse(readFileSync(`tests/fixtures/api/pretrade-live-weth-large-${size}-buy.json`, "utf8")) as Saved).body);
      const i = r.pools.findIndex((p) => p.largeTradesAdded > 0);
      expect(i).toBeGreaterThanOrEqual(0);
      const p = r.pools[i];
      expect(p.tradesComplete).toBe(false);
      expect(p.tradeCount).toBeGreaterThan(3000);
      const row = poolRows(r.pools)[i];
      expect(p.largeTradesAdded).toBe(8);
      expect(row.tradesText).toBe("3,000+");
      expect(row.largeTrades).toBe("includes 8 larger trades from earlier in the 24 hours");
      const out = html(createElement(PretradeResult, { res: r }));
      expect(out).toContain(">3,000+<");
      expect(out).not.toContain("3,007");
      // Under the count in the table and in the phone card: once each, and only for that pool.
      expect(out.match(/data-large="">includes 8 larger trades from earlier in the 24 hours</g)?.length).toBe(2);
      expect(poolRows(r.pools).filter((x) => x.largeTrades !== null).length).toBe(1);
      // The table's Trades column widens to hold the note, and its rows' minimum width grows with it.
      expect(out).toContain("104px 168px;min-width:994px");
      expect(out).not.toMatch(/NaN|undefined|null|Infinity/);
      for (const rr of poolRows(r.pools)) expect(rr.range !== null || rr.reason !== null).toBe(true);
    }
  });
});
