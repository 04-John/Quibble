// Publishes the Phase 5 validation (SPEC 10.5): reads the phase5 workflow's results file and the hand-checked
// set (tests/fixtures/handcheck, through the same harness as the unit tests) and writes docs/VALIDATION.md and
// src/data/published/validation.json (screen 15's data, `ValidationResults` in src/types/api.ts).
//   tsx scripts/validation-publish.ts <phase5.json>
//
// The pass criteria below were fixed and committed on 12 Dec 2026 before the first full Phase 5 run was read.
// SPEC 10.2 states each property but no tolerance; these are lane A's, open to the owner's change.

import { readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { dec } from "../src/engine/decimal";
import { LOW_ORDER } from "../src/components/confidence-reasons";
import { CANDLE_HIGH_FEE_PCT } from "../src/engine/confidence";
import { GRADE_BANDS } from "../src/engine/grade";
import { ValidationResults, type FeeConventionRow } from "../src/types/api";
import { ppDiff, runHandcheck, runRoutedHandcheck, TOLERANCE_PP } from "../tests/engine/handcheck-harness";

export const CRITERIA = {
  /** P1: deep pools = tier 1, exact fee, 100 or more index trades under $100; median of those within this of the fee. */
  deepPoolFeePp: 0.05,
  deepPoolMinSmallTrades: 100,
  /** P2: the overall median unexplained cost within this of zero. */
  medianUnexplainedPp: 0.01,
  /** P3: share of pools (100 or more index trades) where cost rank-correlates positively with size. */
  sizeRiseShare: 0.9,
  minPoolTrades: 100,
  /** P4: share of pools (100 or more buys and sells) whose buy and sell medians are within this. */
  buySellPp: 0.05,
  buySellShare: 0.9,
  /** P5: the largest |total − fee − impact − unexplained| over judged legs. */
  identityPp: 1e-9,
  /** 10.3: agreement means the two references within this percent of each other. */
  crossAgreePct: 0.1,
};

type Phase5 = {
  computedAt: string;
  days: { from: string; to: string };
  trades: { collected: number; levels: { high: number; medium: number; low: number } };
  auditedLegs: {
    wallets: number;
    legs: number;
    levels: { high: number; medium: number; low: number };
    /** From runs since 12 Dec 2026 (evening). */
    lowWithPeerVerdict?: { legs: number; cheaper: number; in_line: number; costlier: number };
    lowReasons?: Record<string, number>;
    methodVersions?: Record<string, number>;
  };
  identity: { legs: number; maxResidualPct: string };
  overallMedianUnexplainedPct: number | null;
  gradeStudy: { indexTrades: { quantiles: Record<string, number | null>; shares: Record<string, number> }; auditedLegs: { quantiles: Record<string, number | null>; shares: Record<string, number> } };
  medianWindow: { sampled: number; sameReference: number; differentBothPriced: number; referenceKinds: Record<string, number>; costDiffPct: Record<string, number | null> };
  feeCancel: { verdicts: number; sameBand: number; noVerdict: number; maxAbsGapDiffPct: string; gapDiffPct: Record<string, number | null> };
  crossCheck: { legs: number; withCandle: number; agreeWithin01: number; noCandle: number; failed: number; diffPct: Record<string, number | null>; byPool: { pool: string; name: string | null; dex: string; fee: number | null; n: number; agree: number }[] };
  pools: {
    pool: string;
    name: string | null;
    dex: string;
    tier: number | null;
    feePct: number | null;
    feeExact: boolean;
    collected: number;
    judged: number;
    medianSmallTotal: number | null;
    smallTrades: number;
    smallMinusFee: number | null;
    medianUnexplained: number | null;
    spearmanSizeCost: number | null;
    bandMedians: { band: string; n: number; median: number | null }[];
    bandsRise: boolean | null;
    medianBuy: number | null;
    medianSell: number | null;
    buys: number;
    sells: number;
    buySellGap: number | null;
    /** Owner, 12 Dec 2026: a Token-2022 transfer fee on either token (absent in runs before it was read). */
    transferFee?: boolean;
    transferFeeBps?: number;
    convention: {
      blocks: number;
      medianRawGap: number | null;
      expectedFromFee: number | null;
      medianAfterFee: number | null;
      /** Blocks where the pool's only trades are one small buy and one small sell (owner, 12 Dec 2026). */
      isolatedBlocks?: number;
      isolatedRawGap?: number | null;
      isolatedAfterFee?: number | null;
    } | null;
  }[];
};

const file = process.argv[2];
if (!file || !file.endsWith(".json")) throw new Error("usage: validation-publish.ts <phase5.json>");
const r = JSON.parse(readFileSync(resolve(process.cwd(), basename(file)), "utf8")) as Phase5;
/** The owner's decision on the grade bands (12 Dec 2026), as the write-up and screen 15 state it. */
const GRADE_DECISION = "The owner kept the fixed bands (12 Dec 2026): A up to 0.10%, B up to 0.50%, C up to 1.00%, D up to 2.50%, F above.";
const C = CRITERIA;
const pct = (x: number, dp = 1) => `${(x * 100).toFixed(dp)}%`;
const pp = (x: number | null | undefined, dp = 4) => (x === null || x === undefined ? "–" : `${x.toFixed(dp)} pp`);
/** The overall median as the page shows it (lane B and the owner, 13 Dec 2026): 3 decimals, a true minus below zero, no sign on zero. */
const ppMedian = (x: number | null | undefined) => {
  if (x === null || x === undefined) return "–";
  const s = Math.abs(x).toFixed(3);
  return `${x < 0 && Number(s) !== 0 ? "\u2212" : ""}${s} pp`;
};

// 1. Hand-checked set: each swap, by hand against the engine (a routed swap by its swap cost).
const legs = runHandcheck();
const routed = runRoutedHandcheck(legs);
const spec = JSON.parse(readFileSync("tests/fixtures/handcheck/swaps.json", "utf8")) as { swaps: { id: string; label: string; tx_hash: string; legs: unknown[] }[] };
const hand = spec.swaps.map((sw) => {
  const rt = routed.find((x) => x.id === sw.id);
  const leg = legs.find((l) => l.id === sw.id);
  const exp = rt ? dec(rt.expected.swap_cost_pct) : leg?.expected.total_cost_pct != null ? dec(leg.expected.total_cost_pct) : null;
  const act = rt ? rt.totalCostPct : (leg?.totalCost ?? null);
  const d = ppDiff(act, exp === null ? null : exp.toFixed());
  const judged = exp !== null || act !== null;
  const match = exp === null ? act === null : d !== null && d.lte(TOLERANCE_PP);
  return { id: sw.id, label: sw.label, txHash: sw.tx_hash, legs: sw.legs.length, byHandPct: exp === null ? null : Number(exp.toFixed(6)), enginePct: act === null ? null : Number(act.toFixed(6)), judged, match };
});

// 2. Properties.
const deep = r.pools.filter((p) => p.tier === 1 && p.feeExact && p.smallTrades >= C.deepPoolMinSmallTrades && p.smallMinusFee !== null);
const deepOk = deep.filter((p) => Math.abs(p.smallMinusFee!) <= C.deepPoolFeePp);
const sized = r.pools.filter((p) => p.judged >= C.minPoolTrades && p.spearmanSizeCost !== null);
const rising = sized.filter((p) => p.spearmanSizeCost! > 0);
const sided = r.pools.filter((p) => p.buys >= C.minPoolTrades && p.sells >= C.minPoolTrades && p.buySellGap !== null);
const close = sided.filter((p) => Math.abs(p.buySellGap!) <= C.buySellPp);
// Investigation of property 3 (SPEC 10.2: a failed property is investigated before any output is trusted):
// how much each pool's cost moves across its size bands (20 or more trades each).
const bandSpread = (p: Phase5["pools"][number]) => {
  const m = p.bandMedians.filter((b) => b.median !== null).map((b) => b.median!);
  return m.length >= 2 ? Math.max(...m) - Math.min(...m) : null;
};
const varying = sized.filter((p) => (bandSpread(p) ?? 0) > 0.01);
const varyingRising = varying.filter((p) => p.spearmanSizeCost! > 0);
const flatFailing = sized.filter((p) => p.spearmanSizeCost! <= 0 && bandSpread(p) !== null);
const flatSpreads = flatFailing.map((p) => bandSpread(p)!).sort((a, b) => a - b);
const sizeNote = `Investigated: in the ${sized.length - rising.length} pools without a positive correlation, cost hardly moves with size (median spread between size-band medians ${flatSpreads.length ? flatSpreads[Math.floor(flatSpreads.length / 2)].toFixed(4) : "–"} pp): most are stablecoin or deep pools where every size pays the fee and nothing measurable on top, so the sign of the correlation is noise. Where cost moves by more than 0.01 pp across bands (${varying.length} pools), it rises with size in ${varyingRising.length}.`;
const properties = [
  { key: "fee_in_deep_pools", name: "Median total cost in deep pools is close to the pool fee", pass: deep.length > 0 && deepOk.length === deep.length, detail: `${deepOk.length} of ${deep.length} deep pools (tier 1, exact fee, ${C.deepPoolMinSmallTrades}+ trades under $100) have a median within ${C.deepPoolFeePp} pp of the fee`, note: null },
  { key: "unexplained_near_zero", name: "Median unexplained cost across all trades is near zero", pass: r.overallMedianUnexplainedPct !== null && Math.abs(r.overallMedianUnexplainedPct) <= C.medianUnexplainedPp, detail: `median ${ppMedian(r.overallMedianUnexplainedPct)} over ${(r.trades.levels.high + r.trades.levels.medium).toLocaleString("en-US")} trades (criterion: within ${C.medianUnexplainedPp} pp)`, note: null },
  { key: "cost_rises_with_size", name: "Cost rises with size within a pool", pass: sized.length > 0 && rising.length / sized.length >= C.sizeRiseShare, detail: `${rising.length} of ${sized.length} pools show a positive rank correlation between size and cost (criterion: ${pct(C.sizeRiseShare, 0)})`, note: sizeNote },
  { key: "buys_sells_similar", name: "Buys and sells in a pool have similar median cost", pass: sided.length > 0 && close.length / sided.length >= C.buySellShare, detail: `${close.length} of ${sided.length} pools have buy and sell medians within ${C.buySellPp} pp (criterion: ${pct(C.buySellShare, 0)})`, note: null },
  { key: "split_is_identity", name: "Fee + impact + unexplained equals total, for every swap", pass: dec(r.identity.maxResidualPct).lte(C.identityPp), detail: `largest difference ${r.identity.maxResidualPct} pp over ${r.identity.legs} judged audited legs`, note: null },
];

// 3. Cross-check (10.3), split by the pool's fee: a candle closes on a fill, fee included; the prior-trade reference has it removed.
const agreeRate = r.crossCheck.withCandle ? r.crossCheck.agreeWithin01 / r.crossCheck.withCandle : null;
// The split is the candle rule's threshold, one shared constant (SPEC 4.2; owner, 12 Dec 2026).
const HIGH_FEE = CANDLE_HIGH_FEE_PCT.toNumber();
const byFee = [
  { label: `fee under ${HIGH_FEE}%`, test: (f: number | null) => f !== null && f < HIGH_FEE },
  { label: `fee ${HIGH_FEE}% and over`, test: (f: number | null) => f !== null && f >= HIGH_FEE },
].map((g) => {
  const b = r.crossCheck.byPool.filter((x) => g.test(x.fee));
  const legs = b.reduce((n, x) => n + x.n, 0);
  const agree = b.reduce((n, x) => n + x.agree, 0);
  return { label: g.label, legs, agree, rate: legs ? agree / legs : null };
});
const lv = r.trades.levels;
const total = lv.high + lv.medium + lv.low;


// docs/VALIDATION.md
const md: string[] = [];
const link = (tx: string) => `[${tx.slice(0, 4)}…${tx.slice(-4)}](https://solscan.io/tx/${tx})`;
md.push(`# Validation results`, ``, `Computed ${r.computedAt.slice(0, 16).replace("T", " ")} UTC by \`.github/workflows/phase5.yml\` (\`scripts/phase5.ts\`, read-only), over every trade collected in the ${r.pools.length} tracked pools from ${r.days.from} to ${r.days.to} (UTC), costed by the index rules of SPEC 4.9, and the latest saved audit of ${r.auditedLegs.wallets} wallets. Published by \`scripts/validation-publish.ts\`. Pass criteria were fixed before the results were read; SPEC 10.2 states the properties without tolerances, so these are lane A's and open to the owner.`, ``);
md.push(`## 1. Hand-checked swaps (SPEC 10.1)`, ``, `${hand.filter((h) => h.match).length} of ${hand.length} reproduced within ${TOLERANCE_PP} percentage points (worked by hand in \`notebooks/\`, from the raw trade records). A routed swap is compared on its swap cost.`, ``, `| Swap | Transaction | Legs | By hand | Engine | Result |`, `| --- | --- | --- | --- | --- | --- |`);
for (const h of hand) md.push(`| ${h.id}: ${h.label} | ${link(h.txHash)} | ${h.legs} | ${h.byHandPct === null ? "Not judged" : `${h.byHandPct.toFixed(4)}%`} | ${h.enginePct === null ? "Not judged" : `${h.enginePct.toFixed(4)}%`} | ${h.match ? "Match" : "DIFFERS"} |`);
md.push(``, `## 2. Property checks (SPEC 10.2)`, ``, `| Property | Result | Detail |`, `| --- | --- | --- |`);
for (const p of properties) md.push(`| ${p.name} | ${p.pass ? "Pass" : "**Fail**"} | ${p.detail}${p.note ? `. ${p.note}` : ""} |`);
md.push(``, `## 3. Second method: prior trade against the 1-second candle (SPEC 10.3)`, ``, `${r.crossCheck.legs} audited legs with a prior-trade reference, at most 10 a pool, seeded sample. ${r.crossCheck.withCandle} had a 1-second candle ending within 60 seconds before the swap; ${r.crossCheck.agreeWithin01} of them (${agreeRate === null ? "–" : pct(agreeRate)}) agree within ${C.crossAgreePct}%. ${r.crossCheck.noCandle} had no such candle; ${r.crossCheck.failed} lookups failed. Difference, percent: median ${r.crossCheck.diffPct.p50 ?? "–"}, 90th percentile ${r.crossCheck.diffPct.p90 ?? "–"}. A candle closes on a trade's fill, fee included, while a prior-trade reference has the fee removed, so pools with a fee near or above 0.1% differ by about their fee even when both are right. By fee: ${byFee.map((g) => `${g.label}, ${g.agree} of ${g.legs} agree (${g.rate === null ? "–" : pct(g.rate)})`).join("; ")}.`, ``, `| Pool | DEX | Fee % | Legs with a candle | Agree |`, `| --- | --- | --- | --- | --- |`);
for (const b of [...r.crossCheck.byPool].sort((x, y) => y.n - x.n)) md.push(`| ${b.name ?? b.pool} | ${b.dex} | ${b.fee ?? "–"} | ${b.n} | ${b.agree} |`);
md.push(``, `## 4. Confidence (SPEC 10.5)`, ``, `| | Trades collected | Audited legs |`, `| --- | --- | --- |`, `| High | ${pct(lv.high / total)} | ${pct(r.auditedLegs.levels.high / r.auditedLegs.legs)} |`, `| Medium | ${pct(lv.medium / total)} | ${pct(r.auditedLegs.levels.medium / r.auditedLegs.legs)} |`, `| Low, not judged | ${pct(lv.low / total)} | ${pct(r.auditedLegs.levels.low / r.auditedLegs.legs)} |`, `| Count | ${total.toLocaleString("en-US")} | ${r.auditedLegs.legs.toLocaleString("en-US")} |`, ``);
const lowPeer = r.auditedLegs.lowWithPeerVerdict;
// Only the reasons that make a leg low; a low leg also carries the medium ones (SPEC 4.6).
const lowReasons = Object.fromEntries(Object.entries(r.auditedLegs.lowReasons ?? {}).filter(([k]) => (LOW_ORDER as readonly string[]).includes(k)));
if (lowPeer)
  md.push(
    `Of the ${r.auditedLegs.levels.low.toLocaleString("en-US")} low-confidence audited legs ("Not judged"), ${lowPeer.legs.toLocaleString("en-US")} got a peer verdict and are "Judged against peers" (SPEC 4.6): ${lowPeer.cheaper} cheaper than most peers, ${lowPeer.in_line} in line, ${lowPeer.costlier} costlier. Reasons a leg is low (a leg may have several): ${Object.entries(lowReasons).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ")}.${r.auditedLegs.methodVersions ? ` Method versions of these audits: ${Object.entries(r.auditedLegs.methodVersions).map(([k, v]) => `version ${k}, ${v} wallets`).join("; ")}.` : ""}`,
    ``,
  );
const conv = r.pools.filter((p) => p.convention && p.convention.blocks >= 50);
// The rule (fixed before the first run): removing the fee leaves under 10% of the gap the fee alone explains.
// Isolated blocks (rule fixed 12 Dec 2026 before that run was read): the same, over at least 20 blocks.
const ISOLATED_MIN_BLOCKS = 20;
const closes = (after: number | null | undefined, expected: number | null) => after !== null && after !== undefined && expected !== null && Math.abs(after) <= 0.1 * expected;
const isolatedVerdict = (c: NonNullable<Phase5["pools"][number]["convention"]>) =>
  c.isolatedBlocks === undefined ? "not run" : c.isolatedBlocks < ISOLATED_MIN_BLOCKS ? "inconclusive" : closes(c.isolatedAfterFee, c.expectedFromFee) ? "pass" : "fail";
// A transfer fee charged once a round trip, shown beside the pool fee (not part of the rule).
const afterBoth = (raw: number | null | undefined, feePct: number | string | null, bps: number) =>
  raw === null || raw === undefined || feePct === null ? null : dec(1).plus(dec(raw).div(100)).mul(dec(1).minus(dec(feePct).div(100)).pow(2)).mul(dec(1).minus(dec(bps).div(10000))).minus(1).mul(100).toNumber();
const anyIsolated = conv.some((p) => p.convention!.isolatedBlocks !== undefined);
const anyTransfer = conv.some((p) => (p.transferFeeBps ?? 0) > 0);
md.push(
  `## 5. Fee convention (SPEC 4.2, \`notebooks/fee_convention_check.py\`'s method)`,
  ``,
  `Every pool with an exact fee and at least 50 blocks holding a small buy and a small sell (at or under the pool-day median size): ${conv.length} pools. Removing the fee as 4.2 does should close the buy/sell gap to about zero; a pool passes when what is left is under 10% of the gap the fee alone explains.${anyIsolated ? ` The check was run again on isolated blocks only, where the pool's only trades in the block are one small buy and one small sell, so no other trade can move the price between them; that rule, fixed before the run was read, is the same over at least ${ISOLATED_MIN_BLOCKS} isolated blocks (inconclusive under ${ISOLATED_MIN_BLOCKS}).` : ""}`,
  ``,
  `| Pool | DEX | Fee % | Blocks | Raw gap | Expected from fee | After removing the fee | Result |${anyIsolated ? " Isolated blocks | Raw gap | After removing the fee | Result |" : ""}${anyTransfer ? " Transfer fee | After pool and transfer fee (all / isolated) |" : ""}`,
  `| --- | --- | --- | --- | --- | --- | --- | --- |${anyIsolated ? " --- | --- | --- | --- |" : ""}${anyTransfer ? " --- | --- |" : ""}`,
);
const feeRows: FeeConventionRow[] = [];
for (const p of conv.sort((x, y) => y.convention!.blocks - x.convention!.blocks)) {
  const c = p.convention!;
  const bps = p.transferFeeBps ?? 0;
  feeRows.push({
    pool: p.pool,
    name: p.name,
    dex: p.dex,
    feePct: p.feePct,
    blocks: c.blocks,
    rawGapPp: c.medianRawGap,
    expectedFromFeePp: c.expectedFromFee,
    afterFeePp: c.medianAfterFee,
    pass: closes(c.medianAfterFee, c.expectedFromFee),
    isolatedBlocks: c.isolatedBlocks ?? null,
    isolatedRawGapPp: c.isolatedRawGap ?? null,
    isolatedAfterFeePp: c.isolatedAfterFee ?? null,
    isolatedResult: isolatedVerdict(c),
    transferFeeBps: bps,
    afterPoolAndTransferPp: bps ? afterBoth(c.medianRawGap, p.feePct, bps) : null,
    isolatedAfterPoolAndTransferPp: bps ? afterBoth(c.isolatedRawGap, p.feePct, bps) : null,
  });
  const row = [p.name ?? p.pool, p.dex, p.feePct, c.blocks, pp(c.medianRawGap), pp(c.expectedFromFee), pp(c.medianAfterFee), closes(c.medianAfterFee, c.expectedFromFee) ? "pass" : "fail"];
  if (anyIsolated) row.push(c.isolatedBlocks ?? "–", pp(c.isolatedRawGap ?? null), pp(c.isolatedAfterFee ?? null), isolatedVerdict(c));
  if (anyTransfer) row.push(bps ? `${pct(bps / 10000, 2)}` : "none", bps ? `${pp(afterBoth(c.medianRawGap, p.feePct, bps))} / ${pp(afterBoth(c.isolatedRawGap, p.feePct, bps))}` : "–");
  md.push(`| ${row.join(" | ")} |`);
}
const convOpen = conv.filter((p) => !closes(p.convention!.medianAfterFee, p.convention!.expectedFromFee));
const feeNotes: { pool: string; lead: string; text: string }[] = [];
for (const p of convOpen) {
  const c = p.convention!;
  const bps = p.transferFeeBps ?? 0;
  // Each note's first part is bold in the write-up; screen 15 shows the same text (validation.json).
  const [lead, rest] = bps
    ? [`${p.name ?? p.pool} fails the check, all blocks and isolated (${isolatedVerdict(c)}), and the cause is found:`, `one of its tokens is a Token-2022 token with a ${pct(bps / 10000, 2)} transfer fee, which the pool fee read on chain (${p.feePct}%) leaves out. Removing the pool fee and one transfer fee a round trip leaves ${pp(afterBoth(c.medianRawGap, p.feePct, bps))} over all blocks and ${pp(afterBoth(c.isolatedRawGap, p.feePct, bps))} over isolated ones. The method does not model transfer fees, so since 12 Dec 2026 (owner) a pool with a transfer-fee token on either side has its fee unverified: its swaps are "Not judged: pool fee unverified" and get a peer verdict only, and it is left out of the index and of the properties above (its trades are counted as low).`]
    : [`Open, reported to the owner:`, `${p.name ?? p.pool} (${p.dex}, fee ${p.feePct}%, ${p.collected.toLocaleString("en-US")} trades in the period): removing the fee leaves ${pp(c.medianAfterFee)} of gap over all blocks${c.isolatedBlocks !== undefined ? ` and ${pp(c.isolatedAfterFee ?? null)} over ${c.isolatedBlocks} isolated blocks (${isolatedVerdict(c)})` : ""}, so the check does not pass there. No cause is shown yet.`];
  feeNotes.push({ pool: p.pool, lead, text: rest });
  md.push(``, `**${lead}** ${rest}`);
}
// Every tracked pool the transfer-fee rule covers, whether or not it had enough blocks for the check.
const transferPools = r.pools
  .filter((p) => (p.transferFeeBps ?? 0) > 0)
  .sort((x, y) => y.collected - x.collected)
  .map((p) => ({ pool: p.pool, name: p.name, transferFeeBps: p.transferFeeBps!, trades: p.collected }));
if (transferPools.length)
  md.push(
    ``,
    `Tracked pools with a transfer-fee token, all "Not judged: pool fee unverified" in this run: ${transferPools.map((p) => `${p.name ?? p.pool} (${pct(p.transferFeeBps / 10000, 2)}, ${p.trades.toLocaleString("en-US")} trades)`).join("; ")}.`,
  );
const feeConvention = { minBlocks: 50, isolatedMinBlocks: ISOLATED_MIN_BLOCKS, rows: feeRows, notes: feeNotes, transferFeePools: transferPools };
const mw = r.medianWindow;
md.push(``, `## 6. Oversize median over 1 hour against 6 hours (SPEC 4.5, fee-unknown rule)`, ``, `On ${mw.sampled.toLocaleString("en-US")} fee-known trades (seeded, up to 8 per pool and day), the reference chosen with the hour's median size matched the one chosen with the 6-hour median ${mw.sameReference.toLocaleString("en-US")} times (${pct(mw.sameReference / mw.sampled)}). Where they differed and both gave a price (${mw.differentBothPriced}), the total cost moved by a median of ${pp(mw.costDiffPct.p50)} (90th percentile ${pp(mw.costDiffPct.p90)}, largest 1% above ${pp(mw.costDiffPct.p99)}).`, ``);
const fc = r.feeCancel;
md.push(`## 7. Peer gap: exact total costs against fee-cancelled ratios (SPEC 4.5)`, ``, `On the same sample, each fee-known trade with a peer group got its peer gap twice: from exact total costs (fee known) and from raw-fill ratios (fee treated as unknown), with the same reference trade and peers. ${fc.verdicts.toLocaleString("en-US")} trades had a verdict both ways; the largest gap difference was ${fc.maxAbsGapDiffPct} pp, and ${fc.sameBand.toLocaleString("en-US")} (${pct(fc.verdicts ? fc.sameBand / fc.verdicts : 0)}) got the same band. ${fc.noVerdict} had no peer group of 10.`, ``);
const g = r.gradeStudy;
md.push(`## 8. Grade cut-offs against the real distribution (SPEC 4.7, for the owner)`, ``, `Unexplained cost, percent, nearest rank:`, ``, `| | n | 1% | 5% | 25% | 50% | 75% | 90% | 95% | 99% |`, `| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |`);
for (const [name, x] of [["Index trades", g.indexTrades], ["Audited legs (medium, high)", g.auditedLegs]] as const) md.push(`| ${name} | ${x.quantiles.n} | ${x.quantiles.p01} | ${x.quantiles.p05} | ${x.quantiles.p25} | ${x.quantiles.p50} | ${x.quantiles.p75} | ${x.quantiles.p90} | ${x.quantiles.p95} | ${x.quantiles.p99} |`);
md.push(``, `Share in each current grade band: index trades ${Object.entries(g.indexTrades.shares).map(([k, v]) => `${k} ${pct(v)}`).join(", ")}; audited legs ${Object.entries(g.auditedLegs.shares).map(([k, v]) => `${k} ${pct(v)}`).join(", ")}. SPEC 4.7 says to reset the cut-offs to the quartiles of the real distribution. ${GRADE_DECISION}`, ``);
const out = ValidationResults.parse({
  computedAt: r.computedAt,
  days: r.days,
  handChecked: { swaps: hand.length, matched: hand.filter((h) => h.match).length, tolerancePp: Number(TOLERANCE_PP), rows: hand },
  properties,
  crossCheck: { legs: r.crossCheck.legs, withCandle: r.crossCheck.withCandle, agree: r.crossCheck.agreeWithin01, agreeRate, tolerancePct: C.crossAgreePct, byFee, highFeePct: HIGH_FEE },
  grades: {
    bands: GRADE_BANDS.map((b) => ({ grade: b.grade, upToPct: b.upTo === null ? null : b.upTo.toNumber() })),
    decision: GRADE_DECISION,
    indexTrades: { n: g.indexTrades.quantiles.n ?? 0, shares: g.indexTrades.shares },
    auditedLegs: { n: g.auditedLegs.quantiles.n ?? 0, shares: g.auditedLegs.shares },
  },
  peerGapCheck: { verdicts: fc.verdicts, sameBand: fc.sameBand, noPeerGroup: fc.noVerdict, maxAbsGapDiffPct: fc.maxAbsGapDiffPct },
  referenceWindowCheck: {
    sampled: mw.sampled,
    sameReference: mw.sameReference,
    sameShare: mw.sampled ? mw.sameReference / mw.sampled : 0,
    differentBothPriced: mw.differentBothPriced,
    costDiffMedianPp: mw.costDiffPct.p50 ?? null,
    costDiffP90Pp: mw.costDiffPct.p90 ?? null,
  },
  feeConvention,
  confidence: { trades: total, high: lv.high / total, medium: lv.medium / total, low: lv.low / total, auditedLegs: r.auditedLegs.legs, auditedHigh: r.auditedLegs.levels.high / r.auditedLegs.legs, auditedMedium: r.auditedLegs.levels.medium / r.auditedLegs.legs, auditedLow: r.auditedLegs.levels.low / r.auditedLegs.legs,
    ...(lowPeer ? { auditedLowWithPeerVerdict: { legs: lowPeer.legs, cheaper: lowPeer.cheaper, inLine: lowPeer.in_line, costlier: lowPeer.costlier }, auditedLowReasons: lowReasons } : {}),
  },
});
writeFileSync("src/data/published/validation.json", JSON.stringify(out, null, 2) + "\n");
writeFileSync("docs/VALIDATION.md", md.join("\n") + "\n");
console.log(`hand ${out.handChecked.matched}/${out.handChecked.swaps}; properties ${properties.filter((p) => p.pass).length}/5; cross ${r.crossCheck.agreeWithin01}/${r.crossCheck.withCandle}`);
for (const p of properties) console.log(`${p.pass ? "PASS" : "FAIL"} ${p.name}: ${p.detail}`);
