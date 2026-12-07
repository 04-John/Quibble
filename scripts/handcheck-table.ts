// Print the hand-checked swaps, expected (notebook) against actual (engine).
//   tsx scripts/handcheck-table.ts
// Reads only files in tests/fixtures; no network, no database.
import { dec } from "../src/engine/decimal";
import { confidenceAgrees, ppDiff, refPrice, relDiff, runHandcheck, sourceName, TOLERANCE_PP } from "../tests/engine/handcheck-harness";

const sig = (x: { toSignificantDigits(n: number): { toString(): string } } | null | undefined, n = 10) => (x ? x.toSignificantDigits(n).toString() : "-");

const rows = runHandcheck().map((l) => {
  const exp = l.expected.reference ?? null;
  const act = refPrice(l.reference);
  const d = relDiff(act, exp?.price);
  const cd = ppDiff(l.totalCost, l.expected.total_cost_pct);
  const feeOk = (l.fee.feePct?.toFixed() ?? null) === (l.expected.fee_pct === null ? null : dec(l.expected.fee_pct).toFixed()) && l.fee.feeSource === l.expected.fee_source;
  const costOk = (l.totalCost === null) === (l.expected.total_cost_pct == null) && (cd === null || cd.lte(TOLERANCE_PP));
  return [
    l.id,
    l.pool,
    l.side,
    l.expected.fee_pct === null ? "-" : `${l.expected.fee_is_lower_bound ? "≥" : ""}${dec(l.expected.fee_pct).toFixed()} ${l.expected.fee_source}`,
    l.fee.feePct === null ? "-" : `${l.fee.feeIsLowerBound ? "≥" : ""}${l.fee.feePct.toFixed()} ${l.fee.feeSource}`,
    exp?.source ?? "none",
    sourceName(l.reference) ?? l.reference.kind,
    exp ? sig(dec(exp.price)) : "-",
    sig(act),
    d === null ? "-" : d.isZero() ? "0" : d.toExponential(1),
    String(exp?.age_seconds ?? "-"),
    "ageSeconds" in l.reference ? String(l.reference.ageSeconds) : "-",
    l.expected.total_cost_pct ? dec(l.expected.total_cost_pct).toFixed(6) : "-",
    l.totalCost ? l.totalCost.toFixed(6) : "-",
    cd === null ? "-" : cd.isZero() ? "0" : cd.toExponential(1),
    l.expected.confidence_note?.replace(/:.*/, "") ?? "-",
    `${l.confidenceBound.level}${l.confidenceBound.reasons.length ? ` (${l.confidenceBound.reasons.map((r) => r.reason).join(", ")})` : ""}`,
    String(l.recentTrades),
    (sourceName(l.reference) ?? "none") === (exp?.source ?? "none") && (d === null || d.lt("1e-12")) && costOk && feeOk && confidenceAgrees(l) ? "match" : "DIFFERS",
  ];
});
const head = ["leg", "pool", "side", "fee exp %", "fee act %", "rule exp", "rule act", "ref exp", "ref act", "rel diff", "age exp", "age act", "cost exp %", "cost act %", "diff pp", "conf note", "conf bound (impact fitted)", "trades 1 h", "result"];
const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
const line = (r: string[]) => r.map((c, i) => c.padEnd(w[i])).join("  ");
console.log(line(head));
for (const r of rows) console.log(line(r));
const bad = rows.filter((r) => r[r.length - 1] !== "match").length;
console.log(`\n${rows.length} legs: ${rows.length - bad} match, ${bad} differ`);
