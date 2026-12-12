import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { fmtCount, fmtRank, fmtUsdSigned } from "@/components/format";
import { heroFigures, HERO_LABEL, indexBand, sampleCardFigures, sampleHref, savedText } from "@/components/home-data";
import { HomeIndexBand } from "@/components/HomeIndexBand";
import { allRow, fmtBp, latestDate, totalTrades } from "@/components/index-data";
import { SampleCards } from "@/components/SampleCards";
import { SampleHeroCard } from "@/components/SampleHeroCard";
import { swapCountText } from "@/components/ShareCard";
import { LegEvidence } from "@/components/SwapEvidence";
import { SAMPLE_WALLETS } from "@/config/samples";
import { AuditResponse, IndexResponse } from "@/types/api";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, replace() {} }) }));

// Real saved responses: GW9u's audit from the deployed site (11 Dec) and lane A's 7-day index.
const body = (f: string) => (JSON.parse(readFileSync(f, "utf8")) as { body: unknown }).body;
const audit = AuditResponse.parse(body("tests/fixtures/ui/audit-peers-judged.json"));
const index = IndexResponse.parse(body("tests/fixtures/api/index-all-7d.json"));
const render = (el: React.ReactElement) => renderToStaticMarkup(el);

describe("01 hero card (owner, 12 Dec 2026)", () => {
  const f = heroFigures(audit);
  const s = audit.summary;

  it("shows the report's own figures: total unexplained, swap count, period, peer rank", () => {
    expect(f.total).toBe(fmtUsdSigned(s.totalUnexplainedUsd!));
    expect(f.wallet).toContain(swapCountText(audit));
    expect(f.period).toBe("unexplained cost, 30 days to 11 Dec 2026");
    expect(f.rank).toBe(`Peer rank ${fmtRank(s.peerRank!)} / 100`);
  });

  it("draws the cost bar from the fee, impact and unexplained USD summed over judged legs", () => {
    expect(f.bar).toEqual({ feePct: s.totalFeeUsd, impactPct: s.totalImpactUsd, unexplainedPct: s.totalUnexplainedUsd });
    expect(heroFigures({ ...audit, summary: { ...s, totalFeeUsd: null } }).bar).toBeNull();
  });

  it("is labelled a sample wallet, never illustrative, and opens the saved report", () => {
    const html = render(createElement(SampleHeroCard, { audit, label: HERO_LABEL }));
    expect(html).toContain("Sample wallet");
    expect(html).toContain("Costlier swaps");
    expect(html).not.toMatch(/illustrative/i);
    expect(html).toContain(`href="${sampleHref(audit.wallet)}"`);
    expect(html).toContain("Open the report");
  });

  it("is the Costlier swaps sample, one of lane A's three", () => {
    expect(SAMPLE_WALLETS.map((w) => w.label)).toContain(HERO_LABEL);
  });
});

// Samples re-picked 12 Dec 2026, night (lane A, SPEC "Sample wallets"): the negative total is now the
// "Mostly low-cost swaps" sample's, and the "Costlier swaps" sample totals a cost.
describe("01 hero card on the real samples (saved 12 Dec 2026)", () => {
  const good = AuditResponse.parse(body("tests/fixtures/ui/sample-good.json"));
  const poor = AuditResponse.parse(body("tests/fixtures/ui/sample-poor.json"));
  it("shows a negative total in green with a true minus, as the report does, and the whole swap count", () => {
    const f = heroFigures(good);
    expect(good.summary.totalUnexplainedUsd!).toBeLessThan(-0.005);
    expect(f.total).toBe(fmtUsdSigned(good.summary.totalUnexplainedUsd!));
    expect(f.total.startsWith("\u2212")).toBe(true);
    expect(f.better).toBe(true);
    const html = render(createElement(SampleHeroCard, { audit: good, label: HERO_LABEL }));
    expect(html).toContain('class="num-xl sig"');
    expect(html).toContain(swapCountText(good));
    expect(heroFigures(audit).better).toBe(false);
  });

  it("shows the Costlier swaps sample's positive total as a cost, not a gain", () => {
    expect(poor.summary.totalUnexplainedUsd!).toBeGreaterThan(0.005);
    expect(heroFigures(poor).better).toBe(false);
    expect(render(createElement(SampleHeroCard, { audit: poor, label: HERO_LABEL }))).not.toContain('class="num-xl sig"');
  });
});

describe("the sticker's claim: every swap's evidence links its transaction on Solscan", () => {
  it("holds for every leg of a real audit, judged or not", () => {
    for (const leg of audit.legs) {
      const html = render(createElement(LegEvidence, { leg, heading: null, wallet: audit.wallet, createdAt: audit.createdAt }));
      expect(html).toContain(`href="https://solscan.io/tx/${leg.txHash}"`);
    }
  });
});

describe("01 index band", () => {
  it("leads with the same median total cost in bp as 10, with trades and pools", () => {
    const date = latestDate(index)!;
    const all = allRow(index, date)!;
    expect(indexBand(index)).toEqual({
      headline: fmtBp(all.medianTotalPct),
      caption: expect.stringContaining("Median total cost per trade, every tracked pool"),
      trades: fmtCount(totalTrades(index)),
      pools: fmtCount(all.pools!),
    });
    expect(render(createElement(HomeIndexBand, { index }))).toContain("Open the index");
  });

  it("is hidden, not filled in, when the index has no day or no headline", () => {
    const empty = { ...index, rows: [] };
    expect(indexBand(empty)).toBeNull();
    expect(render(createElement(HomeIndexBand, { index: empty }))).toBe("");
    const noHeadline = { ...index, rows: index.rows.map((r) => ({ ...r, medianTotalPct: null })) };
    expect(indexBand(noHeadline)).toBeNull();
  });
});

describe("01 sample reports", () => {
  it("shows each sample's label, unexplained cost in $ and peer rank as its report does, and no grade", () => {
    const samples = [{ sample: SAMPLE_WALLETS[0], audit }];
    const html = render(createElement(SampleCards, { samples }));
    expect(html).toContain(SAMPLE_WALLETS[0].label);
    expect(html).toContain(fmtUsdSigned(audit.summary.totalUnexplainedUsd!));
    expect(sampleCardFigures(audit).caption).toBe(`unexplained cost · rank ${fmtRank(audit.summary.peerRank!)} / 100`);
    expect(html).not.toContain('class="grade');
    expect(html).toContain(`href="/wallet/${SAMPLE_WALLETS[0].address}"`);
  });

  it("colours a negative cost green, as the report does", () => {
    const poor = AuditResponse.parse(body("tests/fixtures/ui/sample-poor.json"));
    const f = sampleCardFigures(poor);
    expect(f.better).toBe(poor.summary.totalUnexplainedUsd! <= -0.005);
    expect(f.total).toBe(fmtUsdSigned(poor.summary.totalUnexplainedUsd!));
  });

  it("is hidden when no sample can be read", () => {
    expect(render(createElement(SampleCards, { samples: [] }))).toBe("");
  });

  it("states when the samples were saved", () => {
    expect(savedText([audit])).toBe("Saved 11 Dec 2026");
    expect(savedText([])).toBeNull();
  });
});
