import { readFileSync } from "node:fs";
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { cleanFinding, coverageLine, driverFinding, mainDriver, extraPhrase, feesFinding, findings, gapHolds, medianSize, MIN_GAP_BP, peersFinding, routingFinding, sizeFinding, weightedPct } from "@/components/findings";
import { pairOf } from "@/components/costliest";
import { reportLead } from "@/components/leads";
import { dexName } from "@/components/dex-names";
import { fmtBp, fmtUsd } from "@/components/format";
import { AuditResponse, type AuditedLeg } from "@/types/api";

const load = (name: string) =>
  AuditResponse.parse((JSON.parse(readFileSync(`tests/fixtures/api/${name}.json`, "utf8")) as { body: { audit: unknown } }).body.audit);
const audit = load("audit-saved-judged");
const judged = audit.legs.filter((l) => l.unexplainedPct !== null) as (AuditedLeg & { unexplainedUsd: number })[];
const ADVICE = /\b(you should|try|consider|avoid|use)\b/i;

describe("findings (owner, 11 Dec 2026)", () => {
  it("shows at most three, in the owner's order, and never advice", () => {
    const list = findings(audit);
    expect(list.length).toBeLessThanOrEqual(3);
    const order = ["driver", "peers", "size", "routing", "clean", "fees"];
    expect(list.map((f) => order.indexOf(f.kind))).toEqual([...list.map((f) => order.indexOf(f.kind))].sort((a, b) => a - b));
    for (const f of list) expect(f.text).not.toMatch(ADVICE);
  });

  it("main driver: shown when one pool carries at least 40% of the extra cost (unexplained USD above zero)", () => {
    const extra = judged.filter((l) => l.unexplainedUsd > 0);
    const totalExtra = extra.reduce((a, l) => a.plus(l.unexplainedUsd), new Decimal(0));
    const byPool = new Map<string, Decimal>();
    for (const l of extra) byPool.set(l.poolAddress, (byPool.get(l.poolAddress) ?? new Decimal(0)).plus(l.unexplainedUsd));
    const top = [...byPool.values()].reduce((a, b) => (b.gt(a) ? b : a), new Decimal(0));
    expect(driverFinding(audit) !== null).toBe(totalExtra.gt(0) && top.div(totalExtra).gte(0.4) && top.gte(0.01));
    // One pool's legs made to carry all the extra cost: the condition holds when they cost extra.
    const pool = judged[0].poolAddress;
    const only = { ...audit, legs: audit.legs.map((l) => (l.unexplainedUsd !== null && l.poolAddress !== pool ? { ...l, unexplainedUsd: 0 } : l)) };
    const poolExtra = judged.filter((l) => l.poolAddress === pool && l.unexplainedUsd > 0).reduce((a, l) => a + l.unexplainedUsd, 0);
    expect(driverFinding(only) !== null).toBe(poolExtra >= 0.01);
    // Spread evenly across pools of equal weight below 40%: it does not.
    const pools = [...new Set(judged.map((l) => l.poolAddress))].slice(0, 3);
    const even = { ...audit, legs: judged.filter((l) => pools.includes(l.poolAddress)).map((l) => ({ ...l, unexplainedUsd: 1 / judged.filter((m) => m.poolAddress === l.poolAddress).length })) };
    expect(pools.length === 3 ? driverFinding(even) : null).toBeNull();
  });

  it("main driver: negative unexplained cost elsewhere does not change the share, and the sentence says extra cost", () => {
    const pool = judged[0].poolAddress;
    // The first pool's legs all cost $1 extra; every other leg cost less than expected.
    const mixed = { ...audit, legs: judged.map((l) => ({ ...l, unexplainedUsd: l.poolAddress === pool ? 1 : -5 })) };
    const f = driverFinding(mixed)!;
    const n = judged.filter((l) => l.poolAddress === pool).length;
    const name = `${pairOf(judged[0])} on ${dexName(judged[0].dex)}`;
    // The other legs' −$5 each take the total below zero, so the pool "cost the most" (owner, 13 Dec 2026).
    const net = n - 5 * (judged.length - n);
    expect(net).toBeLessThan(0);
    expect(f.text).toBe(
      `${name} cost the most: ${fmtUsd(n)} extra across ${n} swap${n === 1 ? "" : "s"}. Swaps that cost less than expected brought the total below zero: ${fmtUsd(-net)} less than expected.`,
    );
  });

  it('main driver: "Most of" when the pool\'s extra is no more than the total, "cost the most" when it is more (owner, 13 Dec 2026)', () => {
    const pool = judged[0].poolAddress;
    const n = judged.filter((l) => l.poolAddress === pool).length;
    const name = `${pairOf(judged[0])} on ${dexName(judged[0].dex)}`;
    // Every other leg exactly at $0: the pool's $1 a leg is the whole total.
    const equal = { ...audit, legs: judged.map((l) => ({ ...l, unexplainedUsd: l.poolAddress === pool ? 1 : 0 })) };
    expect(mainDriver(equal)!.overNet).toBe(false);
    expect(driverFinding(equal)!.text).toBe(`Most of your extra cost came from ${name}: ${n} swap${n === 1 ? "" : "s"}, ${fmtUsd(n)} of the extra cost.`);
    // Another pool's legs cost a little less than expected, $0.10 in all: the total is under the pool's extra.
    const others = judged.filter((l) => l.poolAddress !== pool);
    expect(others.length).toBeGreaterThan(0);
    const less = { ...audit, legs: judged.map((l) => ({ ...l, unexplainedUsd: l.poolAddress === pool ? 1 : -0.1 / others.length })) };
    expect(mainDriver(less)!.overNet).toBe(true);
    expect(driverFinding(less)!.text).toBe(
      `${name} cost the most: ${fmtUsd(n)} extra across ${n} swap${n === 1 ? "" : "s"}. Swaps that cost less than expected brought the total down to ${fmtUsd(n - 0.1)}.`,
    );
    const lead = reportLead({ ...less, summary: { ...less.summary, totalUnexplainedUsd: n - 0.1 } });
    expect(lead.endsWith(` The costliest pool was ${name}.`)).toBe(true);
    expect(reportLead({ ...equal, summary: { ...equal.summary, totalUnexplainedUsd: n } }).endsWith(` Most of it came from ${name}.`)).toBe(true);
  });

  it("main driver: not shown when the pool's amount is under $0.01", () => {
    const pool = judged[0].poolAddress;
    const tiny = { ...audit, legs: judged.map((l) => ({ ...l, unexplainedUsd: l.poolAddress === pool ? 0.009 / judged.filter((m) => m.poolAddress === pool).length : 0 })) };
    expect(driverFinding(tiny)).toBeNull();
  });

  it("main driver: not shown when the swaps cost no more than expected overall", () => {
    const better = { ...audit, legs: audit.legs.map((l) => (l.unexplainedUsd !== null ? { ...l, unexplainedUsd: -Math.abs(l.unexplainedUsd) } : l)) };
    expect(driverFinding(better)).toBeNull();
  });

  it("peers: k of n legs with a peer verdict were costlier than most peers; shown when k is at least 1", () => {
    const hand = AuditResponse.parse(JSON.parse(readFileSync("tests/fixtures/ui/handcheck-audit.json", "utf8")));
    const verdicts = hand.legs.filter((l) => l.peerVerdict !== null);
    expect(verdicts.length).toBeGreaterThan(0);
    // The hand-check audit's verdicts are all in line: nothing to say.
    expect(peersFinding(hand)).toBeNull();
    const first = verdicts[0];
    const costlier = { legs: hand.legs.map((l) => (l === first ? { ...l, peerVerdict: { ...first.peerVerdict!, band: "costlier" as const } } : l)) };
    expect(peersFinding(costlier)?.text).toBe(`In 1 of ${verdicts.length} swaps compared with peers, you paid more than most traders in the same pool.`);
    expect(peersFinding({ legs: hand.legs.map((l) => ({ ...l, peerVerdict: null })) })).toBeNull();
  });

  it("size: splits at the median judged size, dollar-weighted, with at least 5 swaps on each side", () => {
    const cut = medianSize(judged);
    const over = judged.filter((l) => l.sizeUsd > cut);
    const under = judged.filter((l) => l.sizeUsd <= cut);
    const f = sizeFinding(audit);
    expect(f !== null).toBe(over.length >= 5 && under.length >= 5 && gapHolds(weightedPct(over), weightedPct(under)));
    if (f) expect(f.text).toContain(`cost ${fmtBp(weightedPct(over))} extra`);
    const few = { ...audit, legs: judged.slice(0, 9) };
    expect(sizeFinding(few)).toBeNull();
  });

  it("routing: needs at least 3 graded routed and 3 graded direct transactions", () => {
    const graded = audit.swaps.filter((s) => s.status === "graded" && s.inputUsd);
    const routed = graded.filter((s) => s.legCount > 1);
    const direct = graded.filter((s) => s.legCount === 1);
    const w = (xs: typeof graded) => weightedPct(xs.map((s) => ({ unexplainedUsd: s.unexplainedUsd!, sizeUsd: s.inputUsd! })));
    expect(routingFinding(audit) !== null).toBe(routed.length >= 3 && direct.length >= 3 && gapHolds(w(routed), w(direct)));
    expect(routingFinding({ ...audit, swaps: [...routed.slice(0, 3), ...direct.slice(0, 2)] })).toBeNull();
  });

  it("clean result: shown when at least 70% of judged swaps are graded A or B", () => {
    const good = judged.filter((l) => l.grade === "A" || l.grade === "B").length;
    expect(cleanFinding(audit) !== null).toBe(good / judged.length >= 0.7);
    const allA = { ...audit, legs: judged.map((l) => ({ ...l, grade: "A" as const })) };
    expect(cleanFinding(allA)?.text).toBe(`${judged.length} of ${judged.length} fully measured swaps were graded A or B.`);
    const noneAB = { ...audit, legs: judged.map((l) => ({ ...l, grade: "D" as const })) };
    expect(cleanFinding(noneAB)).toBeNull();
  });

  it("fees and unexplained: shown whenever a transaction is fully judged, from the summary's sums", () => {
    const f = feesFinding(audit);
    expect(f !== null).toBe(audit.swaps.some((s) => s.status === "graded") && audit.summary.totalFeeUsd !== null);
    expect(feesFinding({ ...audit, swaps: audit.swaps.map((s) => ({ ...s, status: "partly_judged" as const })) })).toBeNull();
    expect(feesFinding({ ...audit, summary: { ...audit.summary, totalFeeUsd: null } })).toBeNull();
  });

  it("coverage: a line of its own whenever any swap is unjudged, naming the commonest reason and its DEX", () => {
    const unjudged = audit.legs.filter((l) => l.unexplainedPct === null && l.peerVerdict === null);
    const line = coverageLine(audit);
    expect(line?.count ?? 0).toBe(unjudged.length);
    if (line) expect(line.text).toMatch(/^\d+ swaps? couldn't be judged, mostly because [a-z].* on .+\.$/);
    expect(coverageLine({ legs: judged })).toBeNull();
    // A leg judged against peers is not counted as unjudged.
    const low = audit.legs.find((l) => l.unexplainedPct === null)!;
    const hand = AuditResponse.parse(JSON.parse(readFileSync("tests/fixtures/ui/handcheck-audit.json", "utf8")));
    const verdict = hand.legs.find((l) => l.peerVerdict !== null)!.peerVerdict;
    expect(coverageLine({ legs: [...judged, { ...low, peerVerdict: verdict }] })).toBeNull();
  });

  it("weights a group's extra cost by dollars, not by swap", () => {
    expect(weightedPct([{ unexplainedUsd: 1, sizeUsd: 100 }, { unexplainedUsd: 0, sizeUsd: 900 }])).toBe(0.1);
  });

  describe("size and routing in basis points, hidden under a 1.0 bp gap (owner, 12 Dec 2026)", () => {
    const rate = (l: { unexplainedUsd: number | null; sizeUsd: number }) => l.unexplainedUsd! / l.sizeUsd;

    it("hides both on the saved 100-leg audit, whose groups sit under 1.0 bp apart", () => {
      const cut = medianSize(judged);
      const p = weightedPct(judged.filter((l) => l.sizeUsd > cut));
      const q = weightedPct(judged.filter((l) => l.sizeUsd <= cut));
      expect(gapHolds(p, q)).toBe(false);
      expect(sizeFinding(audit)).toBeNull();
      expect(routingFinding(audit)).toBeNull();
    });

    it("size: shows in bp with one decimal when real legs' groups are 1.0 bp apart or more", () => {
      const bySize = [...judged].sort((a, b) => a.sizeUsd - b.sizeUsd);
      const half = Math.floor(bySize.length / 2);
      const big = [...bySize.slice(half)].sort((a, b) => rate(b) - rate(a)).slice(0, 5);
      const small = [...bySize.slice(0, half)].sort((a, b) => rate(a) - rate(b)).slice(0, 5);
      const legs = [...big, ...small];
      const [p, q] = [weightedPct(big), weightedPct(small)];
      expect(gapHolds(p, q)).toBe(true);
      const f = sizeFinding({ ...audit, legs });
      expect(f?.text).toBe(`Swaps over ${fmtUsd(medianSize(legs))} cost ${extraPhrase(p)} on average; smaller ones ${extraPhrase(q)}.`);
      expect(f?.text).toMatch(/[\d.]+ bp (extra|less than expected) on average; smaller ones [\d.]+ bp (extra|less than expected)\.$/);
      expect(f?.text).not.toMatch(/−[\d.]+ bp extra/);
    });

    it("routing: shows in bp when real transactions are 1.0 bp apart or more, hides when not", () => {
      const graded = audit.swaps.filter((s) => s.status === "graded" && s.unexplainedUsd !== null && s.inputUsd);
      const r = (s: (typeof graded)[number]) => s.unexplainedUsd! / s.inputUsd!;
      const routed = graded.filter((s) => s.legCount > 1).sort((a, b) => r(a) - r(b));
      const direct = graded.filter((s) => s.legCount === 1).sort((a, b) => r(a) - r(b));
      const w = (xs: typeof graded) => weightedPct(xs.map((s) => ({ unexplainedUsd: s.unexplainedUsd!, sizeUsd: s.inputUsd! })));
      const apart = { ...audit, swaps: [...routed.slice(0, 3), ...direct.slice(-3)] };
      expect(gapHolds(w(routed.slice(0, 3)), w(direct.slice(-3)))).toBe(true);
      expect(routingFinding(apart)?.text).toBe(`Routed swaps cost ${extraPhrase(w(routed.slice(0, 3)))} on average; direct swaps ${extraPhrase(w(direct.slice(-3)))}.`);
      expect(gapHolds(w(routed), w(direct))).toBe(false);
      expect(routingFinding({ ...audit, swaps: [...routed, ...direct] })).toBeNull();
    });

    it("compares the figures as displayed: a 1.0 bp shown gap holds, 0.9 does not", () => {
      // Pairs of real weighted figures from the saved audit's legs, compared after rounding to 0.1 bp.
      const real = judged.map((l) => (l.unexplainedUsd / l.sizeUsd) * 100);
      for (const a of real.slice(0, 20)) {
        for (const b of real.slice(0, 20)) {
          const shown = Math.abs(Number(fmtBp(a)!.replace("\u2212", "-").replace(" bp", "")) - Number(fmtBp(b)!.replace("\u2212", "-").replace(" bp", "")));
          expect(gapHolds(a, b)).toBe(Math.round(shown * 10) >= MIN_GAP_BP * 10);
        }
      }
    });
  });
});

describe("extra cost in words (owner, 12 Dec 2026, late night)", () => {
  it("says less than expected for a negative figure, never a negative extra", () => {
    expect(extraPhrase(-0.25)).toBe("25.0 bp less than expected");
    expect(extraPhrase(0.03)).toBe("3.0 bp extra");
    expect(extraPhrase(0)).toBe("0.0 bp extra");
    expect(extraPhrase(-0.0004)).toBe("0.0 bp extra");
  });
});
