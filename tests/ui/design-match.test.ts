import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { driverCard, driverOf } from "@/components/findings";
import { judgedShare } from "@/components/report-data";
import { SharedReport } from "@/components/SharedReport";
import { SummaryStats } from "@/components/SummaryStats";
import { WalletReport } from "@/components/WalletReport";
import { AuditResponse } from "@/types/api";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => new URLSearchParams() }));

// Real saved audits: lane A's three samples (12 Dec) and the hand-check audit.
const load = (f: string) => {
  const j = JSON.parse(readFileSync(f, "utf8")) as { body?: unknown };
  return AuditResponse.parse(j.body ?? j);
};
const poor = load("tests/fixtures/ui/sample-poor.json");
const hand = load("tests/fixtures/ui/handcheck-audit.json");
const html = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/&#x27;/g, "'");

describe("17 and 09 coverage: the report's could-be-judged count (owner, 12 Dec 2026)", () => {
  it("shows judged fully or against peers, of every swap, exactly as the report's judged share", () => {
    const j = judgedShare(poor.summary);
    const out = html(createElement(SummaryStats, { summary: poor.summary }));
    expect(out).toContain("Swaps that could be judged");
    expect(out).toContain(`${j.total}<span class="num-md ink3"> of ${j.of}</span>`);
    expect(out).not.toContain("high confidence");
  });
});

describe("M4's second card: the main driver's share, when the findings give one", () => {
  it("is not shown when other pools' negative cost puts the share above 100% (real samples)", () => {
    // Samples re-picked 12 Dec 2026, night: the "Costlier swaps" sample now has the share above 100%.
    expect(driverOf(poor)!.share.gt(1)).toBe(true);
    expect(driverCard(poor)).toBeNull();
    expect(driverOf(hand)!.share.gt(1)).toBe(true);
    expect(driverCard(hand)).toBeNull();
  });

  it("gives the whole-percent share and the swap count when the share is a real share", () => {
    // The hand-check audit's legs with no negative unexplained cost: every share is then at most 100%.
    const legs = hand.legs.filter((l) => l.unexplainedUsd === null || l.unexplainedUsd >= 0);
    const d = driverOf({ ...hand, legs });
    expect(d).not.toBeNull();
    expect(d!.share.lte(1)).toBe(true);
    const card = driverCard({ ...hand, legs })!;
    expect(card.share).toBe(`${d!.share.times(100).toDecimalPlaces(0).toString()}%`);
    expect(card.text).toMatch(/^Of the unexplained cost is (one|\d+) .+ swaps?$/);
  });
});

describe("05/M4 header and quick actions, as drawn", () => {
  const out = html(createElement(WalletReport, { audit: poor, csvExport: true }));

  it("has the wallet avatar after the share button", () => {
    expect(out).toMatch(new RegExp(String.raw`aria-label="Share report"[\s\S]*?<span class="avatar[^"]*" aria-hidden="true">${poor.wallet.slice(0, 2)}<\/span>`));
  });

  it("shows Share, Export, Pre-trade, Method on desktop and Swaps, Share, Check, Method on the phone", () => {
    expect(out).toMatch(/<span class="desk-only"><button[^>]*class="qa"[^>]*>[\s\S]*?Export<\/button><\/span>/);
    expect(out).toMatch(/<span class="desk-only"><a class="qa" href="\/check">[\s\S]*?Pre-trade<\/a><\/span>/);
    expect(out).toMatch(/<span class="phone-only"><a class="qa" href="\/check">[\s\S]*?Check<\/a><\/span>/);
  });
});

describe("09 shared view", () => {
  it('says "Audit your own wallet", as drawn', () => {
    expect(html(createElement(SharedReport, { audit: poor }))).toContain("Audit your own wallet");
  });
});
