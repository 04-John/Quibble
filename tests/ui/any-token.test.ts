import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { IndexResponse, PretradeResponse } from "@/types/api";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => new URLSearchParams() }));

// The index read and the pre-trade route, swapped for saved responses so nothing is fetched.
const indexRead = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/app/costs/index-read", () => ({ readIndexPage: async () => indexRead.value }));
const route = vi.hoisted(() => ({ status: 200, body: null as unknown }));
vi.mock("@/app/api/pretrade/route", () => ({ GET: async () => new Response(JSON.stringify(route.body), { status: route.status }) }));

const { FEATURES } = await import("@/config/features");
const { poolRows, FEE_UNKNOWN, FEE_UNVERIFIED, PARTIAL_TRADES } = await import("@/components/pretrade-data");
const { PretradeResult } = await import("@/components/PretradeResult");
const { PretradeMissing } = await import("@/components/PretradeMissing");
const { CheckSkeleton, FETCHING_TEXT } = await import("@/components/CheckSkeleton");
const { TokenPicker, UNTRACKED_NOTE } = await import("@/components/TokenPicker");
const { tokenCards } = await import("@/components/pretrade-data");
const { knownUntracked } = await import("@/app/check/[mint]/tracked");
const { readPretradePage } = await import("@/app/check/[mint]/pretrade-read");

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el).replace(/<!-- -->/g, "").replace(/&#x27;/g, "'");
const body = (p: string) => (JSON.parse(readFileSync(p, "utf8")) as { body: unknown }).body;
// Lane A's real responses: SOL at $4,000, where one Meteora pool has few trades this size (13 Dec 2026).
const sol4k = PretradeResponse.parse(body("tests/fixtures/api/pretrade-busy-sol-4k-buy.json"));
const index = IndexResponse.parse(body("tests/fixtures/api/index-all-7d.json"));
const NOT_ESTIMATED = "Not estimated: few trades this size in the last 24 hours";
const SOL = "So11111111111111111111111111111111111111112";

describe('pool rows with no estimate say why, in the estimate\'s place (owner, 12 Dec 2026, late night)', () => {
  it("SOL at $4,000: the few-trades pool shows the sentence where its bar and range would be; the others are estimated", () => {
    const rows = poolRows(sol4k.pools);
    const few = sol4k.pools.findIndex((p) => p.notEstimated === "few_trades_this_size");
    expect(few).toBeGreaterThanOrEqual(0);
    expect(rows[few]).toMatchObject({ reason: NOT_ESTIMATED, bar: null, range: null, impact: null, cheapest: false });
    expect(rows[few].fee).not.toBeNull(); // the fee is known; only the impact is not estimated
    for (const [i, r] of rows.entries()) if (i !== few) expect(r.reason).toBeNull();
    const out = html(createElement(PretradeResult, { res: sol4k }));
    // Desktop table and phone cards both carry it as the row's estimate.
    expect(out.match(new RegExp(`data-reason="">${NOT_ESTIMATED}<`, "g"))?.length).toBe(2);
    expect(out).not.toContain("No estimate<");
  });

  it('a pool with no fee shows "Fee unknown: not estimated", or "Fee unverified" for a transfer-fee token, never a figure', () => {
    const base = sol4k.pools[0];
    const none = { ...base, feePct: null, expectedImpactPct: null, typicalUnexplained: null, impactSource: "none" as const };
    const [unknown, unverified] = poolRows([
      { ...none, feeUnknownReason: "fee_unknown" as const },
      { ...none, poolAddress: `${base.poolAddress}x`, feeUnknownReason: "fee_unverified" as const },
    ]);
    expect(unknown).toMatchObject({ reason: FEE_UNKNOWN, fee: null, impact: null, range: null, bar: null });
    expect(unverified).toMatchObject({ reason: FEE_UNVERIFIED, fee: null, range: null });
    expect(FEE_UNKNOWN).toBe("Fee unknown: not estimated");
    const out = html(createElement(PretradeResult, { res: { ...sol4k, pools: [{ ...none, feeUnknownReason: "fee_unknown" }] } }));
    expect(out).toContain(`data-reason="">${FEE_UNKNOWN}<`);
    expect(out).not.toContain("data-lead"); // nothing can be estimated, so no first line either
  });

  it("a fetched pool whose 24 hours ran past the pages fetched says its estimate rests on the latest trades", () => {
    const rows = poolRows(sol4k.pools.map((p, i) => (i === 0 ? { ...p, tradesComplete: false } : p)));
    expect(rows[0].partialTrades).toBe(true);
    expect(rows[1].partialTrades).toBe(false);
    expect(html(createElement(PretradeResult, { res: { ...sol4k, pools: sol4k.pools.map((p, i) => (i === 0 ? { ...p, tradesComplete: false } : p)) } }))).toContain(PARTIAL_TRADES);
  });
});

describe("any-token pre-trade, behind anyTokenPretrade (owner, 12 Dec 2026, late night)", () => {
  it("ships off; with it off, nothing of it shows", () => {
    expect(FEATURES.anyTokenPretrade).toBe(false);
    const picker = html(createElement(TokenPicker, { cards: tokenCards(index.tokens) }));
    expect(picker).toContain("Only tracked tokens can be checked");
    expect(picker).not.toContain(UNTRACKED_NOTE);
    expect(html(createElement(CheckSkeleton, { bare: true }))).not.toContain(FETCHING_TEXT);
    const missing = html(createElement(PretradeMissing, { mint: SOL, read: { kind: "not_found", message: null } }));
    expect(missing).toContain("does not track a pool for this token.");
    // The page reads the flag first and, off, takes the old path without the extra index read.
    const page = readFileSync("src/app/check/[mint]/page.tsx", "utf8");
    expect(page).toMatch(/if \(!anyToken\) return <Result mint=\{mint\} size=\{size\} side=\{side\} anyToken=\{false\} \/>;\s+[^\n]*\n\s+const fetching = await knownUntracked\(mint\);/);
  });

  it("on: the picker restores the design's note about untracked tokens", () => {
    expect(UNTRACKED_NOTE).toBe("A token that is not tracked can still be checked. The first check takes longer, because its recent trades are fetched on request.");
    expect(html(createElement(TokenPicker, { cards: tokenCards(index.tokens), anyToken: true }))).toContain(UNTRACKED_NOTE);
  });

  it('on: the loading state says "Fetching this token\'s recent trades, about 10 seconds the first time", only for a token known to be untracked', async () => {
    expect(FETCHING_TEXT).toBe("Fetching this token's recent trades, about 10 seconds the first time");
    expect(html(createElement(CheckSkeleton, { bare: true, fetching: true }))).toContain(`role="status" data-fetching="">${FETCHING_TEXT}</p>`);
    indexRead.value = index;
    expect(index.tokens.some((t) => t.mint === SOL)).toBe(true);
    expect(await knownUntracked(SOL)).toBe(false);
    expect(await knownUntracked("EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm")).toBe(true);
    indexRead.value = null; // index unreadable: claim nothing
    expect(await knownUntracked("EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm")).toBe(false);
  });

  it("on: a fetched token's result says it is not tracked and when it was fetched, and has no 7-day chart", () => {
    const fetched = { ...sol4k, source: "fetched" as const, fetchedAt: sol4k.asOf, bands: [], liquidity: null };
    const out = html(createElement(PretradeResult, { res: fetched }));
    expect(out).toMatch(/Not tracked: 3 pools and their last 24 hours of trades fetched at /);
    expect(out).not.toContain("Total cost by trade size");
    expect(out).not.toContain("Not enough similar trades in the last 7 days");
    expect(out).toContain("data-lead"); // the first line still answers the question
    const tracked = html(createElement(PretradeResult, { res: sol4k }));
    expect(tracked).toContain("3 tracked pools");
    expect(tracked).toContain("Total cost by trade size");
  });

  it("on: the route's 404, 429 and 503 reach the page with the route's own sentence", async () => {
    route.status = 404;
    route.body = { error: "not_found", message: "No pool for this token was found on Solana." };
    const nf = await readPretradePage(SOL, 1000, "buy");
    expect(nf).toEqual({ kind: "not_found", message: "No pool for this token was found on Solana." });
    expect(html(createElement(PretradeMissing, { mint: SOL, read: nf as never, anyToken: true }))).toContain(">No pool for this token was found on Solana.<");
    route.status = 429;
    route.body = { error: "rate_limited", message: "Too many new token checks from this connection. Try again in a minute.", retryAfter: 30 };
    const busy = await readPretradePage(SOL, 1000, "buy");
    expect(busy).toEqual({ kind: "busy", message: "Too many new token checks from this connection. Try again in a minute." });
    route.status = 503;
    route.body = { error: "upstream_unavailable", message: "Today's data allowance is used up, so only tracked tokens can be checked until midnight UTC." };
    const allowance = await readPretradePage(SOL, 1000, "buy");
    expect(html(createElement(PretradeMissing, { mint: SOL, read: allowance as never, anyToken: true }))).toContain("only tracked tokens can be checked until midnight UTC.");
    route.status = 500;
    route.body = { error: "internal", message: "x" };
    expect(await readPretradePage(SOL, 1000, "buy")).toEqual({ kind: "error" });
  });
});

describe("any-token screens on lane A's real fetched responses (pretrade-fixture.yml run 49043733092)", () => {
  const useless = PretradeResponse.parse(body("tests/fixtures/api/pretrade-untracked-fee.json"));
  const solo = PretradeResponse.parse(body("tests/fixtures/api/pretrade-untracked-nofee.json"));

  it("USELESS, every fee read: not tracked and fetched, a first line, each pool's reason or figure, no 7-day chart", () => {
    expect(useless.source).toBe("fetched");
    expect(useless.bands).toEqual([]);
    const out = html(createElement(PretradeResult, { res: useless }));
    expect(out).toMatch(/Not tracked: 3 pools and their last 24 hours of trades fetched at /);
    expect(out).toMatch(/data-lead="">Cheapest place to buy \$1,000 of USELESS right now: /);
    expect(out).not.toContain("Total cost by trade size");
    // One time on the line: the liquidity is read at the fetch.
    expect(out.match(/ at 13 Dec 2026, \d\d:\d\d UTC/g)?.length).toBe(1);
    const rows = poolRows(useless.pools);
    for (const [i, p] of useless.pools.entries()) {
      if (p.notEstimated === "few_trades_this_size") expect(rows[i]).toMatchObject({ reason: NOT_ESTIMATED, range: null });
      else expect(rows[i].range).not.toBeNull();
    }
    expect(out.match(new RegExp(`data-reason="">${NOT_ESTIMATED}<`, "g"))?.length).toBe(2 * useless.pools.filter((p) => p.notEstimated).length);
  });

  it('SOLO, no pool estimable: "Fee unknown: not estimated", "Not estimated: few trades…", the no-fit reason, and no first line', () => {
    const rows = poolRows(solo.pools);
    for (const [i, p] of solo.pools.entries()) {
      expect(rows[i].range).toBeNull();
      expect(rows[i].bar).toBeNull();
      if (p.feePct === null) expect(rows[i].reason).toBe(p.feeUnknownReason === "fee_unverified" ? FEE_UNVERIFIED : FEE_UNKNOWN);
      else if (p.notEstimated === "few_trades_this_size") expect(rows[i].reason).toBe(NOT_ESTIMATED);
      else expect(rows[i].reason).toBe("Under 20 usable trades in 24 hours to fit the impact");
    }
    expect(solo.pools.some((p) => p.feeUnknownReason === "fee_unknown")).toBe(true);
    const out = html(createElement(PretradeResult, { res: solo }));
    expect(out).toContain(`data-reason="">${FEE_UNKNOWN}<`);
    expect(out).not.toContain("data-lead");
    expect(out).toContain(">MetaDAO · SOLO / USDC<");
    expect(out).toContain("No estimate at this size");
    expect(out).toMatch(/Not tracked: 3 pools and their last 24 hours of trades fetched at /);
  });
});
