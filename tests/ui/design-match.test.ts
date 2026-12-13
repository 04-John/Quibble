import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Decimal from "decimal.js";
import { driverCard, driverFinding, driverOf } from "@/components/findings";
import { fmtUsd } from "@/components/format";
import { pairOf } from "@/components/costliest";
import { SAMPLE_WALLETS } from "@/config/samples";
import { judgedShare } from "@/components/report-data";
import { SharedReport } from "@/components/SharedReport";
import { SavedAuditStats } from "@/components/SavedAuditStats";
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
    // 17: the saved audit's coverage figure; 09: the report card's coverage line (owner, 13 Dec 2026).
    const out = html(createElement(SavedAuditStats, { summary: poor.summary }));
    expect(out).toContain("Swaps that could be judged");
    expect(out).toContain(`${j.total}<span class="num-md ink3"> of ${j.of}</span>`);
    expect(out).not.toContain("high confidence");
    const card = html(createElement(SharedReport, { audit: poor }));
    expect(card).toContain(`${j.total} of ${j.of} swaps could be judged: ${j.full} fully measured, ${j.peers} judged against peers only.`);
  });
});

describe("main driver on the extra cost only (owner, 12 Dec 2026, night): M4's card and the finding agree", () => {
  const samples = ["good", "average", "poor"].map((n) => load(`tests/fixtures/ui/sample-${n}.json`));
  const mixed = samples.find((a) => a.wallet === SAMPLE_WALLETS.find((w) => w.label === "Typical swaps")!.address)!;

  // Worked out here from the legs, independently of findings.ts.
  const expected = (a: AuditResponse) => {
    const extra = a.legs.filter((l) => l.unexplainedPct !== null && l.unexplainedUsd !== null && l.unexplainedUsd > 0);
    const total = extra.reduce((t, l) => t.plus(l.unexplainedUsd!), new Decimal(0));
    const byPool = new Map<string, { usd: Decimal; n: number }>();
    for (const l of extra) {
      const p = byPool.get(l.poolAddress) ?? { usd: new Decimal(0), n: 0 };
      byPool.set(l.poolAddress, { usd: p.usd.plus(l.unexplainedUsd!), n: p.n + 1 });
    }
    const top = [...byPool.values()].reduce<{ usd: Decimal; n: number } | null>((b, p) => (b === null || p.usd.gt(b.usd) ? p : b), null);
    return top && { share: top.usd.div(total), n: top.n, usd: top.usd };
  };

  it("measures the Typical swaps sample's driver against its extra cost, never above 100%", () => {
    expect(mixed.summary.totalUnexplainedUsd!).toBeLessThan(0); // net negative, so the old net share broke
    const e = expected(mixed)!;
    expect(e.share.lte(1)).toBe(true);
    const card = driverCard(mixed)!;
    expect(card.share).toBe(`${e.share.times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toString()}%`);
    expect(card.text).toMatch(new RegExp(`^Of the extra cost is (one|${e.n}) .+ swaps?$`));
  });

  it("on every real audit: the share is at most 100%, and the card and the finding name the same pool, count and amount", () => {
    for (const a of [...samples, hand]) {
      const e = expected(a);
      const d = driverOf(a);
      if (e === null) {
        expect(d).toBeNull();
        expect(driverCard(a)).toBeNull();
        continue;
      }
      expect(d!.share.toString()).toBe(e.share.toString());
      expect(d!.share.lte(1)).toBe(true);
      expect(d!.legs.length).toBe(e.n);
      const f = driverFinding(a);
      expect(f !== null).toBe(e.share.gte(0.4) && e.usd.gte(0.01));
      if (f) {
        // "Most of" only when the pool's extra is no more than the net total (owner, 13 Dec 2026).
        const net = a.legs.filter((l) => l.unexplainedPct !== null && l.unexplainedUsd !== null).reduce((t, l) => t.plus(l.unexplainedUsd!), new Decimal(0));
        expect(f.text).toContain(e.usd.lte(net) ? `${fmtUsd(e.usd.toNumber())} of the extra cost.` : `cost the most: ${fmtUsd(e.usd.toNumber())} extra across `);
        expect(f.text).toContain(`${pairOf(d!.legs[0])} on `);
        expect(driverCard(a)!.text).toContain(pairOf(d!.legs[0]));
      }
    }
  });

  it("falls back to the high-confidence card only when no swap cost extra", () => {
    const none = { ...mixed, legs: mixed.legs.map((l) => (l.unexplainedUsd !== null && l.unexplainedUsd > 0 ? { ...l, unexplainedUsd: -l.unexplainedUsd } : l)) };
    expect(driverCard(none)).toBeNull();
    expect(driverFinding(none)).toBeNull();
    const out = html(createElement(WalletReport, { audit: none, csvExport: false }));
    expect(out).toContain("Transactions audited at high confidence");
    expect(html(createElement(WalletReport, { audit: mixed, csvExport: false }))).toContain(driverCard(mixed)!.text);
  });
});

describe("05/M4 header and quick actions, as drawn", () => {
  const out = html(createElement(WalletReport, { audit: poor, csvExport: true }));

  it("has the wallet avatar after the share button", () => {
    expect(out).toMatch(new RegExp(`aria-label="Share report"[\\s\\S]*?<span class="avatar[^"]*" aria-hidden="true">${poor.wallet.slice(0, 2)}<\/span>`));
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
