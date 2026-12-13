import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AuditResponse, IndexResponse } from "@/types/api";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => new URLSearchParams() }));

const { withWalletGrade } = await import("@/data/audit-plan");
const { WalletReport } = await import("@/components/WalletReport");
const { AuditUnavailable, UNAVAILABLE_OURS } = await import("@/components/AuditUnavailable");
const { reportLead } = await import("@/components/leads");
const { peersFinding } = await import("@/components/findings");
const { fmtDetail, VALIDATION } = await import("@/components/validation-data");
const { PropertyChecks } = await import("@/components/PropertyChecks");
const { TokenPicker, ANY_TOKEN_INTRO } = await import("@/components/TokenPicker");
const { SampleHeroCard } = await import("@/components/SampleHeroCard");
const { tokenCards } = await import("@/components/pretrade-data");
const { HIGH_TX_TIP } = await import("@/components/terms");
const { SharedReport } = await import("@/components/SharedReport");

// The live sweep's report: the "Costlier swaps" sample's saved audit (812AJc…, 12 Dec), graded as served.
const raw = JSON.parse(readFileSync("tests/fixtures/ui/sample-poor.json", "utf8")) as { body?: unknown };
const poor = withWalletGrade(AuditResponse.parse(raw.body ?? raw));
const html = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/<!-- -->/g, "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"');

describe("report counts say what they count (owner, 13 Dec 2026)", () => {
  const s = poor.summary;
  const out = html(createElement(WalletReport, { audit: poor, csvExport: false }));

  it("81 of 100 swaps judged: 50 fully measured, 31 against peers only", () => {
    expect([s.judgedLegs + s.peerJudgedLegs!, s.totalLegs, s.judgedLegs, s.peerJudgedLegs]).toEqual([81, 100, 50, 31]);
    expect(out).toContain("81 of 100");
    expect(out).toContain("Swaps that could be judged, of all in this report");
    expect(out).toContain("50 fully measured: fee, impact and extra cost");
    expect(out).toContain("31 judged against peers only");
  });

  it("17 of 69 are transactions, said so, with what a transaction is in its tooltip", () => {
    expect(s.coverage).toEqual({ highTransactions: 17, transactions: 69 });
    expect(out).toContain("17 of 69 transactions at high confidence");
    expect(out).toContain(`title="${HIGH_TX_TIP}"`);
    expect(out).not.toMatch(/>\s*17 of 69 at high confidence/);
  });

  it("the peer rank's 50 and the peers finding's 77 name their swaps", () => {
    expect(s.peerRankLegs).toBe(50);
    expect(out).toContain("did better, across the 50 fully measured swaps with a peer group");
    const withVerdict = poor.legs.filter((l) => l.peerVerdict !== null).length;
    expect(withVerdict).toBe(77);
    expect(peersFinding(poor)!.text).toBe("In 26 of 77 swaps compared with peers, you paid more than most traders in the same pool.");
    for (const row of poor.dex) expect(out).toContain(`${row.judgedLegs} fully measured swap${row.judgedLegs === 1 ? "" : "s"}`);
    expect(out).not.toMatch(/\d judged swaps?</);
  });
});

describe('"not reachable" with a saved audit reads like the current report (owner, 13 Dec 2026)', () => {
  const out = html(createElement(AuditUnavailable, { wallet: poor.wallet, saved: poor, savedHref: `/r/${poor.wallet}` }));

  it("leads with the report's sentence, then wallet grade, extra cost and coverage", () => {
    expect(out).toContain(reportLead(poor));
    expect(out).toContain(`aria-label="Wallet grade ${poor.summary.walletGrade}"`);
    expect(out).toContain(`Over the ${poor.summary.walletGradeSwaps} transactions with every swap fully measured`);
    expect(out).toContain(">Extra cost<");
    expect(out).toContain(">$1.05<");
    expect(out).toContain("Over the 50 swaps fully measured");
    expect(out).toContain('81<span class="num-md ink3"> of 100</span>');
    expect(out).toContain("Last saved · ");
  });

  it("no peer rank and no per-leg unexplained median", () => {
    expect(out).not.toMatch(/peer rank/i);
    expect(out).not.toContain("Unexplained, per judged leg");
    expect(out).not.toContain("Share of peers who did better");
  });

  it("an audit with nothing graded or measured says so instead of a figure", () => {
    const none = { ...poor, summary: { ...poor.summary, walletGrade: null, walletGradePct: null, walletGradeSwaps: 0, totalUnexplainedUsd: null, judgedLegs: 0 } };
    const page = html(createElement(AuditUnavailable, { wallet: poor.wallet, saved: none }));
    expect(page).toContain("Not graded");
    expect(page).toContain("Not judged");
    expect(page).not.toContain("$");
  });
});

describe("validation details: percentage points to 3 decimals, no sign on zero (owner, 13 Dec 2026)", () => {
  it("formats long pp figures and leaves criteria as published", () => {
    expect(fmtDetail("median -0.000000 pp over 783,478 trades (criterion: within 0.01 pp)")).toBe("median 0.000 pp over 783,478 trades (criterion: within 0.01 pp)");
    expect(fmtDetail("median 0.0004 pp")).toBe("median 0.000 pp");
    expect(fmtDetail("median -0.0126 pp")).toBe("median −0.013 pp");
    expect(fmtDetail("median 1.23456 pp")).toBe("median 1.235 pp");
    expect(fmtDetail("8 of 8 deep pools have a median within 0.05 pp of the fee")).toBe("8 of 8 deep pools have a median within 0.05 pp of the fee");
  });

  it("the published checks show no negative zero", () => {
    const out = html(createElement(PropertyChecks, { properties: VALIDATION.properties }));
    // Published as "-0.000000 pp" on 12 Dec; since 13 Dec (owner) scripts/validation-publish.ts writes "0.000 pp" itself
    // (lane A changed this line). The page must show no negative zero either way.
    expect(VALIDATION.properties.some((p) => p.detail.includes("median 0.000 pp"))).toBe(true);
    expect(out).not.toMatch(/-0\.0+ pp/);
    expect(out).toContain("median 0.000 pp over 783,478 trades");
  });
});

describe("/check intro and the home sticker (owner, 13 Dec 2026)", () => {
  const index = IndexResponse.parse((JSON.parse(readFileSync("tests/fixtures/api/index-all-7d.json", "utf8")) as { body: unknown }).body);

  it('says "Any Solana token" only when any-token pre-trade is on', () => {
    expect(ANY_TOKEN_INTRO).toBe("Any Solana token: type its name or paste its mint.");
    expect(html(createElement(TokenPicker, { cards: tokenCards(index.tokens), anyToken: true }))).toContain(ANY_TOKEN_INTRO);
    expect(html(createElement(TokenPicker, { cards: tokenCards(index.tokens) }))).not.toContain("Any Solana token");
  });

  it('keeps "check it" together and balances the sticker\'s lines', () => {
    const out = html(createElement(SampleHeroCard, { audit: poor, label: "Costlier swaps" }));
    expect(out).toContain("Open any swap on Solscan and check it");
    expect(out.match(/text-balance/g)?.length).toBe(2);
  });
});

describe("the shared /r/ page reads like the current report (owner, 13 Dec 2026)", () => {
  const out = html(createElement(SharedReport, { audit: poor }));
  const card = out.slice(out.indexOf('aria-label="Report card"'), out.indexOf('aria-label="Costliest swaps"'));

  it("wallet grade beside the first sentence, about this wallet rather than the reader's", () => {
    expect(card).toContain(`aria-label="Wallet grade ${poor.summary.walletGrade}"`);
    expect(card).toContain(">Wallet grade<");
    expect(reportLead(poor, "wallet")).toBe(
      "Of this wallet's last 100 swaps, the 50 we could fully measure cost $1.05 extra beyond fees and price impact. The costliest pool was BLOXIOM / SOL on PumpSwap.",
    );
    expect(card).toContain(`data-lead="">${reportLead(poor, "wallet")}<`);
    expect(card).not.toContain("your last");
  });

  it("then the extra cost and coverage, and no peer rank or per-leg unexplained median anywhere above the swaps", () => {
    expect(card).toContain(">Extra cost, 100 most recent swaps<");
    expect(card).toContain(">$1.05<");
    expect(card).toContain("81 of 100 swaps could be judged: 50 fully measured, 31 judged against peers only.");
    expect(card).not.toMatch(/peer rank/i);
    expect(out).not.toMatch(/peer rank|Share of peers who did better/i);
    expect(out).not.toContain("Unexplained, per judged leg");
  });

  it("the third-person sentence covers every case the report's does", () => {
    const s = poor.summary;
    expect(reportLead({ ...poor, summary: { ...s, totalUnexplainedUsd: null, judgedLegs: 0 } }, "wallet")).toBe(
      "None of this wallet's last 100 swaps could be fully measured, so there is no extra cost to show.",
    );
    expect(reportLead({ ...poor, summary: { ...s, judgedLegs: s.totalLegs } }, "wallet")).toMatch(/^This wallet's last 100 swaps cost /);
    expect(reportLead({ ...poor, summary: { ...s, totalLegs: 1, judgedLegs: 0, totalUnexplainedUsd: null } }, "wallet")).toBe(
      "This wallet's last swap could not be fully measured, so there is no extra cost to show.",
    );
  });
});

describe("screen 17's wording by cause (owner, 13 Dec 2026)", () => {
  const page = (cause: Parameters<typeof AuditUnavailable>[0]["cause"], saved: typeof poor | null) =>
    html(createElement(AuditUnavailable, { wallet: poor.wallet, cause, saved }));

  it("our own failure: the owner's three sentences with a saved audit, the first two without", () => {
    expect(UNAVAILABLE_OURS.join(" ")).toBe("We couldn't load new trades just now. Nothing is wrong with your wallet. You're seeing the last saved audit.");
    const withSaved = page({ kind: "ours" }, poor);
    expect(withSaved).toContain(">We couldn't load new trades just now.<");
    expect(withSaved).toContain(">Nothing is wrong with your wallet. You're seeing the last saved audit.<");
    expect(withSaved).not.toContain("data provider");
    const none = page({ kind: "ours" }, null);
    expect(none).toContain(">Nothing is wrong with your wallet.<");
    expect(none).not.toContain("saved audit");
  });

  it("the provider's failure keeps its wording; the paused route shows its own message", () => {
    expect(page({ kind: "provider" }, poor)).toContain("Live trade data is not reachable right now");
    const msg = "New audits are paused until midnight UTC to stay within the data allowance. Reports saved earlier still open.";
    const paused = page({ kind: "message", message: msg }, null);
    expect(paused).toContain(`>${msg}<`);
    expect(paused).not.toContain("not reachable");
  });
});
