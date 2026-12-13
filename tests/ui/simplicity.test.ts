import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AuditResponse, PretradeResponse } from "@/types/api";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => new URLSearchParams() }));

const { reportLead, pretradeLead } = await import("@/components/leads");
const { driverFinding } = await import("@/components/findings");
const { fmtCount, fmtUsd } = await import("@/components/format");
const { cheapestPool, headline, poolLabel } = await import("@/components/pretrade-data");
const { WalletReport } = await import("@/components/WalletReport");
const { PretradeResult } = await import("@/components/PretradeResult");
const { PlainWords } = await import("@/components/SwapEvidence");
const { ShareCard } = await import("@/components/ShareCard");
const { SharedReport } = await import("@/components/SharedReport");
const { HomeLanding, HOME_HEADLINE, HOME_SUBLINE } = await import("@/components/HomeLanding");
const { Footer, FOOTER_TAGLINE } = await import("@/components/Footer");
const { EXTRA_COST_TIP } = await import("@/components/terms");
const { walletGradeNote } = await import("@/components/leads");
const { SampleCards } = await import("@/components/SampleCards");
const { SampleHeroCard } = await import("@/components/SampleHeroCard");
const { withWalletGrade } = await import("@/data/audit-plan");
const { SAMPLE_WALLETS } = await import("@/config/samples");
const { fmtPct } = await import("@/components/format");

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) =>
  renderToStaticMarkup(el).replace(/<!-- -->/g, "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
const audit = (f: string) => {
  const j = JSON.parse(readFileSync(f, "utf8")) as { body?: unknown };
  return AuditResponse.parse(j.body ?? j);
};
const pretrade = (name: string) => PretradeResponse.parse((JSON.parse(readFileSync(`tests/fixtures/api/pretrade-${name}.json`, "utf8")) as { body: unknown }).body);
// Real saved audits: lane A's three samples and the hand-check audit.
const samples = ["good", "average", "poor"].map((n) => audit(`tests/fixtures/ui/sample-${n}.json`));
const all = [...samples, audit("tests/fixtures/ui/handcheck-audit.json")];

describe("the report's first line (owner, 12 Dec 2026, night): exact about what the figure covers", () => {
  const whoOf = (a: AuditResponse) => {
    const { totalLegs: n, judgedLegs: k } = a.summary;
    return k >= n ? `Your last ${fmtCount(n)} swaps` : `Of your last ${fmtCount(n)} swaps, the ${k === 1 ? "one" : fmtCount(k)} we could fully measure`;
  };

  it("says the fully measured swaps' extra cost in $, and the main driver only when its finding holds", () => {
    for (const a of all) {
      const total = a.summary.totalUnexplainedUsd!;
      const who = whoOf(a);
      const lead = reportLead(a);
      if (total <= -0.005) {
        expect(lead).toBe(`${who} cost ${fmtUsd(-total)} less than expected.`);
      } else if (fmtUsd(total) === "$0.00") {
        expect(lead).toBe(`${who} cost what fees and price impact explain.`);
      } else {
        const f = driverFinding(a);
        const most = f?.text.match(/^Most of your extra cost came from (.+?): /)?.[1];
        const costliest = f?.text.match(/^(.+?) cost the most: /)?.[1];
        const tail = most ? ` Most of it came from ${most}.` : costliest ? ` The costliest pool was ${costliest}.` : "";
        expect(lead).toBe(`${who} cost ${fmtUsd(total)} extra beyond fees and price impact.${tail}`);
      }
    }
  });

  it("on the real samples: Costlier swaps names the measured count and its driver; Mixed costs is less than expected; Mostly low-cost swaps measured every swap", () => {
    const [good, average, poor] = samples;
    expect(poor.summary.judgedLegs).toBeLessThan(poor.summary.totalLegs);
    // 812AJc…: BLOXIOM / SOL alone cost $3.36 extra, more than the $1.05 net, so it is "the costliest pool".
    expect(reportLead(poor)).toBe(
      "Of your last 100 swaps, the 50 we could fully measure cost $1.05 extra beyond fees and price impact. The costliest pool was BLOXIOM / SOL on PumpSwap.",
    );
    expect(driverFinding(poor)!.text).toBe(
      "BLOXIOM / SOL on PumpSwap cost the most: $3.36 extra across 4 swaps. Swaps that cost less than expected brought the total down to $1.05.",
    );
    expect(reportLead(average)).toMatch(/^Of your last \d+ swaps, the \d+ we could fully measure cost \$[\d.]+ less than expected\.$/);
    // 82ureU…: every swap fully judged, so the sentence needs no "of".
    expect(good.summary.judgedLegs).toBe(good.summary.totalLegs);
    expect(reportLead(good)).toMatch(/^Your last \d+ swaps cost /);
  });

  it("never guesses: nothing fully measured says so; a total that rounds to $0.00 says fees and price impact explain it", () => {
    const a = samples[2];
    const n = fmtCount(a.summary.totalLegs);
    expect(reportLead({ ...a, summary: { ...a.summary, totalUnexplainedUsd: null, judgedLegs: 0 } })).toBe(
      `None of your last ${n} swaps could be fully measured, so there is no extra cost to show.`,
    );
    expect(reportLead({ ...a, summary: { ...a.summary, totalUnexplainedUsd: 0.004 } })).toBe(
      `Of your last ${n} swaps, the ${fmtCount(a.summary.judgedLegs)} we could fully measure cost what fees and price impact explain.`,
    );
    expect(reportLead({ ...a, summary: { ...a.summary, judgedLegs: 1 } })).toMatch(new RegExp(`^Of your last ${n} swaps, the one we could fully measure cost `));
  });

  it("opens the report: under the title, before the notices and the summary card", () => {
    const a = samples[2];
    const out = html(createElement(WalletReport, { audit: a, csvExport: false }));
    const lead = out.indexOf("data-lead");
    expect(lead).toBeGreaterThan(out.indexOf("Wallet report</span></h1>"));
    expect(lead).toBeLessThan(out.indexOf('aria-label="Headline"'));
    expect(out).toContain(`>${reportLead(a)}</p>`);
  });
});

describe("the swap page opens with In plain words (owner, 12 Dec 2026, night)", () => {
  const leg = samples[2].legs.find((l) => l.unexplainedPct !== null && l.peers.rank !== null)!;

  it("renders the verdict sentence as the lead, with peer rank and confidence beside it", () => {
    const out = html(createElement(PlainWords, { legs: [leg] }));
    expect(out).toContain('aria-label="In plain words"');
    expect(out).toMatch(/data-lead="">This swap cost (what|[\d.]+% (more|less) than) the pool fee and its size explain\./);
    expect(out).toContain("Peer rank");
    expect(out).toContain("Confidence");
  });

  it("sits above the cost details on desktop, and the sentence above the figure on phone", () => {
    const src = readFileSync("src/components/SwapEvidence.tsx", "utf8");
    const page = src.slice(src.indexOf("export function SwapEvidence("));
    expect(page.indexOf("<PlainWords legs={legs} />")).toBeGreaterThan(0);
    expect(page.indexOf("<PlainWords legs={legs} />")).toBeLessThan(page.indexOf('<div className="split g6'));
    expect(page).not.toContain('aria-label="Verdict"');
    const phone = page.slice(page.indexOf('<div className="stack g2 phone-only">'));
    expect(phone.indexOf("<LeadLine>")).toBeLessThan(phone.indexOf("{EXTRA_COST}</span>"));
  });
});

describe("the pre-trade check's first line (owner, 12 Dec 2026, night)", () => {
  it("names the cheapest pool and its likely cost, the headline's own figures", () => {
    for (const f of ["busy-sol", "busy-sol-10k-sell", "thin-peaq", "thin-peaq-20k-buy"]) {
      const res = pretrade(f);
      const name = res.symbol!;
      const h = headline(res);
      const pool = cheapestPool(res.pools);
      if (h.kind === "none" || !pool) {
        expect(pretradeLead(res, name)).toBeNull();
        continue;
      }
      const likely = h.kind === "range" ? `${h.low}–${h.high}` : h.value;
      expect(pretradeLead(res, name)).toBe(
        `Cheapest place to ${res.side} $${fmtCount(res.sizeUsd)} of ${name} right now: ${poolLabel(pool, res.pools)}, likely ${likely}${h.atLeast ? " or more" : ""}.`,
      );
    }
  });

  it("opens the result under the token's name, before the headline figure", () => {
    const res = pretrade("busy-sol");
    const out = html(createElement(PretradeResult, { res }));
    const lead = out.indexOf("data-lead");
    expect(lead).toBeGreaterThan(0);
    expect(out.slice(lead)).toMatch(/^data-lead="">Cheapest place to buy \$1,000 of SOL right now: /);
    expect(lead).toBeLessThan(out.indexOf("Likely cost in the cheapest pool"));
  });

  it("has no lead when no pool can be estimated", () => {
    const res = pretrade("busy-sol");
    const none = { ...res, pools: [] };
    expect(pretradeLead(none, "SOL")).toBeNull();
    expect(html(createElement(PretradeResult, { res: none }))).not.toContain("data-lead");
  });
});

describe('"extra cost" in headlines and hero figures; "unexplained" in the tooltip', () => {
  const poor = samples[2];

  it("on the report's summary card and its per-swap chart", () => {
    const out = html(createElement(WalletReport, { audit: poor, csvExport: false }));
    expect(out).toMatch(/title="The unexplained cost: [^"]+"><span class="desk-only">Extra cost, /);
    expect(out).toContain(">Extra cost per swap</h2>");
    expect(out).not.toContain("Unexplained cost,");
    expect(out).not.toContain("Unexplained cost per swap");
    expect(EXTRA_COST_TIP).toMatch(/^The unexplained cost: /);
  });

  it("on the share card and the shared view", () => {
    expect(html(createElement(ShareCard, { audit: poor }))).toContain("Extra cost, ");
    const shared = html(createElement(SharedReport, { audit: poor }));
    expect(shared).toContain(`title="${EXTRA_COST_TIP}">Extra cost</span>`);
    expect(shared).not.toContain(">Unexplained cost<");
  });

  it("the Method page keeps the term", () => {
    expect(readFileSync("src/app/method/page.tsx", "utf8")).toContain("What remains is the unexplained cost.");
  });
});

describe("home hero copy and footer tagline (owner, 12 Dec 2026, night)", () => {
  it("uses the owner's headline and subline, the name from its one constant", () => {
    expect(HOME_HEADLINE).toBe("Every swap comes with a receipt you never get.");
    expect(HOME_SUBLINE).toBe(
      "Paste a Solana wallet. quibble shows what each swap really cost: the fee, the price impact, and the extra you paid that neither explains.",
    );
    const out = html(createElement(HomeLanding));
    expect(out).toContain(`${HOME_HEADLINE}</h1>`);
    expect(out).toContain(`>${HOME_SUBLINE}</p>`);
    expect(out).not.toContain("See what your swaps really cost.");
  });

  it("puts the tagline in the footer and keeps the disclaimer and both attribution links", () => {
    expect(FOOTER_TAGLINE).toBe("quibble. Because small costs add up.");
    const out = html(createElement(Footer));
    expect(out).toContain(`>${FOOTER_TAGLINE}</span>`);
    expect(out).toContain("Estimates from public onchain trades. Not financial advice.");
    expect(out).toContain('href="https://www.geckoterminal.com"');
    expect(out).toContain('href="https://www.coingecko.com/en/api/"');
  });
});

describe("wallet grade (SPEC 4.7; owner, 12 Dec 2026, night)", () => {
  // As served: lane A's withWalletGrade on each sample's saved audit.
  const graded = samples.map((a) => withWalletGrade(a));

  it("every sample is graded as served, and the grade is on the report, large, beside the first line", () => {
    for (const a of graded) {
      expect(a.summary.walletGrade).not.toBeNull();
      const out = html(createElement(WalletReport, { audit: a, csvExport: false }));
      const grade = out.indexOf(`aria-label="Wallet grade ${a.summary.walletGrade}"`);
      expect(grade).toBeGreaterThan(out.indexOf("Wallet report</span></h1>"));
      expect(grade).toBeLessThan(out.indexOf("data-lead"));
      expect(out).toMatch(new RegExp(`class="grade (good|bad)? ?xl" aria-label="Wallet grade ${a.summary.walletGrade}"`));
    }
  });

  it("its tooltip says what it is set on, from the summary's own fields", () => {
    for (const a of graded) {
      const s = a.summary;
      const note = walletGradeNote(s)!;
      const k = s.walletGradeSwaps;
      expect(note.startsWith(`Wallet grade ${s.walletGrade}: the ${k === 1 ? "one transaction" : `${fmtCount(k)} transactions`} whose every swap could be fully measured `)).toBe(true);
      const pct = fmtPct(Math.abs(s.walletGradePct!));
      if (pct !== "0.00%") expect(note).toContain(`${pct} ${s.walletGradePct! > 0 ? "extra" : "less than expected"} over what went in`);
    }
  });

  it("no grade when no swap is graded: nothing is shown, never a placeholder", () => {
    const a = { ...graded[2], summary: { ...graded[2].summary, walletGrade: null, walletGradePct: null, walletGradeSwaps: 0 } };
    expect(walletGradeNote(a.summary)).toBeNull();
    const out = html(createElement(WalletReport, { audit: a, csvExport: false }));
    expect(out).not.toContain("Wallet grade");
  });

  it("is on each home sample card and on the hero card", () => {
    const loaded = graded.map((audit) => ({ sample: SAMPLE_WALLETS.find((w) => w.address === audit.wallet)!, audit }));
    expect(loaded.every((l) => l.sample)).toBe(true);
    const cards = html(createElement(SampleCards, { samples: loaded }));
    for (const { audit } of loaded) expect(cards).toContain(`aria-label="Wallet grade ${audit.summary.walletGrade}"`);
    // Grade and extra cost only: no peer rank on the cards (owner, 12 Dec 2026, late night).
    expect(cards).not.toMatch(/rank/i);
    const hero = loaded.find((l) => l.sample.label === "Costlier swaps")!;
    const heroOut = html(createElement(SampleHeroCard, { audit: hero.audit, label: hero.sample.label }));
    expect(heroOut).toContain(`aria-label="Wallet grade ${hero.audit.summary.walletGrade}"`);
    // The hero shows the grade, the extra cost, the swap count and period, and the way to the report; no peer rank.
    expect(heroOut).not.toMatch(/rank/i);
    expect(heroOut).toContain(">Open the report<");
  });
});
