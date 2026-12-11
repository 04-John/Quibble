import { readFileSync } from "node:fs";
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  cleanFinding,
  coverageLine,
  driverFinding,
  peersFinding,
  feesFinding,
  findings,
  medianSize,
  routingFinding,
  sizeFinding,
  weightedPct,
} from "@/components/findings";
import { fmtPct } from "@/components/format";
import { AuditResponse, type AuditedLeg } from "@/types/api";

const load = (name: string) =>
  AuditResponse.parse((JSON.parse(readFileSync(`tests/fixtures/api/${name}.json`, "utf8")) as { body: { audit: unknown } }).body.audit);
const audit = load("audit-saved-judged");
const judged = audit.legs.filter((l) => l.unexplainedPct !== null) as (AuditedLeg & { unexplainedUsd: number })[];
const total = judged.reduce((a, l) => a.plus(l.unexplainedUsd), new Decimal(0));
const ADVICE = /\b(you should|try|consider|avoid|use)\b/i;

describe("findings (owner, 11 Dec 2026)", () => {
  it("shows at most three, in the owner's order, and never advice", () => {
    const list = findings(audit);
    expect(list.length).toBeLessThanOrEqual(3);
    const order = ["driver", "peers", "size", "routing", "clean", "fees"];
    expect(list.map((f) => order.indexOf(f.kind))).toEqual([...list.map((f) => order.indexOf(f.kind))].sort((a, b) => a - b));
    for (const f of list) expect(f.text).not.toMatch(ADVICE);
  });

  it("main driver: shown when one pool carries at least 40% of the unexplained USD", () => {
    const byPool = new Map<string, Decimal>();
    for (const l of judged) byPool.set(l.poolAddress, (byPool.get(l.poolAddress) ?? new Decimal(0)).plus(l.unexplainedUsd));
    const top = [...byPool.values()].reduce((a, b) => (b.gt(a) ? b : a));
    expect(driverFinding(audit) !== null).toBe(total.gt(0) && top.div(total).gte(0.4));
    // One pool's legs made to carry all the unexplained cost: the condition holds.
    const pool = judged[0].poolAddress;
    const only = { ...audit, legs: audit.legs.map((l) => (l.unexplainedUsd !== null && l.poolAddress !== pool ? { ...l, unexplainedUsd: 0 } : l)) };
    const poolUsd = judged.filter((l) => l.poolAddress === pool).reduce((a, l) => a + l.unexplainedUsd, 0);
    expect(driverFinding(only) !== null).toBe(poolUsd > 0);
    // Spread evenly across pools of equal weight below 40%: it does not.
    const pools = [...new Set(judged.map((l) => l.poolAddress))].slice(0, 3);
    const even = { ...audit, legs: judged.filter((l) => pools.includes(l.poolAddress)).map((l) => ({ ...l, unexplainedUsd: 1 / judged.filter((m) => m.poolAddress === l.poolAddress).length })) };
    expect(pools.length === 3 ? driverFinding(even) : null).toBeNull();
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
    expect(peersFinding(costlier)?.text).toBe(`In 1 of ${verdicts.length} swaps, you paid more than most traders in the same pool.`);
    expect(peersFinding({ legs: hand.legs.map((l) => ({ ...l, peerVerdict: null })) })).toBeNull();
  });

  it("size: splits at the median judged size, dollar-weighted, with at least 5 swaps on each side", () => {
    const cut = medianSize(judged);
    const over = judged.filter((l) => l.sizeUsd > cut);
    const under = judged.filter((l) => l.sizeUsd <= cut);
    const f = sizeFinding(audit);
    expect(f !== null).toBe(over.length >= 5 && under.length >= 5);
    if (f) expect(f.text).toContain(`cost ${fmtPct(weightedPct(over))} extra`);
    const few = { ...audit, legs: judged.slice(0, 9) };
    expect(sizeFinding(few)).toBeNull();
  });

  it("routing: needs at least 3 graded routed and 3 graded direct transactions", () => {
    const graded = audit.swaps.filter((s) => s.status === "graded" && s.inputUsd);
    const routed = graded.filter((s) => s.legCount > 1);
    const direct = graded.filter((s) => s.legCount === 1);
    expect(routingFinding(audit) !== null).toBe(routed.length >= 3 && direct.length >= 3);
    expect(routingFinding({ ...audit, swaps: [...routed.slice(0, 3), ...direct.slice(0, 2)] })).toBeNull();
    if (routed.length >= 3 && direct.length >= 3) expect(routingFinding({ ...audit, swaps: [...routed.slice(0, 3), ...direct.slice(0, 3)] })).not.toBeNull();
  });

  it("clean result: shown when at least 70% of judged swaps are graded A or B", () => {
    const good = judged.filter((l) => l.grade === "A" || l.grade === "B").length;
    expect(cleanFinding(audit) !== null).toBe(good / judged.length >= 0.7);
    const allA = { ...audit, legs: judged.map((l) => ({ ...l, grade: "A" as const })) };
    expect(cleanFinding(allA)?.text).toBe(`${judged.length} of ${judged.length} judged swaps were graded A or B.`);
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
});
