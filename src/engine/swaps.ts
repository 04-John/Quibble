// Routed swaps (SPEC 4.7 "Routed swaps", decided 4 Dec and 7 Dec 2026). Each
// leg keeps its own grade; this groups legs by transaction and sums them. The
// swap's input is the legs whose input token no other leg of the transaction
// produces (a split route adds up, a two-hop route counts its first hop only);
// in a cycle, where every input token is produced by another leg, the first leg
// in transaction order is the input (decided 7 Dec 2026).

import { D, dec, type DecimalInput } from "./decimal";
import { countsInTotals, type Confidence } from "./confidence";
import { legGrade, type Grade } from "./grade";

export interface SwapLeg {
  txHash: string;
  /** Position inside the transaction: the fourth segment of the trade id (SPEC 13). */
  order: number;
  /** The token the leg takes in (the trade's from_token_address) and gives out. */
  inputMint: string;
  outputMint: string;
  /** The leg's volume_in_usd. */
  sizeUsd: DecimalInput;
  totalCostPct: DecimalInput | null;
  unexplainedUsd: DecimalInput | null;
  confidence: Confidence;
}

export interface SwapSummary {
  txHash: string;
  legs: number;
  /** Σ volume_in_usd over the input legs; null only when that is not positive. */
  inputUsd: D | null;
  /** "graded" when every leg is judged (medium or high); otherwise "Partly judged". "no_input": zero input value. */
  status: "graded" | "partly_judged" | "no_input";
  totalCostUsd: D | null;
  /** Shown, not graded (decided 7 Dec 2026). */
  totalCostPct: D | null;
  unexplainedUsd: D | null;
  /** What the swap's grade is set on (decided 7 Dec 2026). */
  unexplainedPct: D | null;
  grade: Grade | null;
}

/**
 * SPEC 4.7 (decided 4 and 7 Dec 2026): the swap's input in USD, Σ volume_in_usd
 * over the legs whose input token no other leg of the transaction produces; in
 * a cycle, the first leg's in transaction order. Null when not positive.
 */
export function swapInputUsd(a: { legs: Pick<SwapLeg, "order" | "inputMint" | "outputMint" | "sizeUsd">[] }): D | null {
  let inputLegs = a.legs.filter((l) => !a.legs.some((o) => o !== l && o.outputMint === l.inputMint));
  if (inputLegs.length === 0 && a.legs.length > 0) inputLegs = [[...a.legs].sort((x, y) => x.order - y.order)[0]];
  const usd = inputLegs.reduce((s, l) => s.plus(dec(l.sizeUsd)), new D(0));
  return inputLegs.length && usd.gt(0) ? usd : null;
}

/** SPEC 4.7: Σ (leg total cost % × leg volume_in_usd), and that ÷ the swap's input, in percent. */
export function swapTotalCost(a: { legs: Pick<SwapLeg, "sizeUsd" | "totalCostPct">[]; inputUsd: DecimalInput }): { usd: D; pct: D } {
  let usd = new D(0);
  for (const l of a.legs) {
    if (l.totalCostPct === null) throw new Error("swapTotalCost: a leg has no total cost");
    usd = usd.plus(dec(l.totalCostPct).div(100).mul(dec(l.sizeUsd)));
  }
  return { usd, pct: usd.div(dec(a.inputUsd)).mul(100) };
}

/**
 * SPEC 4.7: one transaction's legs summed. Percentages are summed leg USD ÷
 * the swap's input USD; a leg's total cost in USD is its total cost % × its
 * volume_in_usd. Figures and grade only when every leg is medium or high.
 */
export function swapSummary(a: { legs: SwapLeg[] }): SwapSummary {
  const legs = a.legs;
  const inputUsd = swapInputUsd({ legs });
  const base = { txHash: legs[0]?.txHash ?? "", legs: legs.length, inputUsd };
  const none = { totalCostUsd: null, totalCostPct: null, unexplainedUsd: null, unexplainedPct: null, grade: null };

  if (inputUsd === null) return { ...base, status: "no_input", ...none };
  if (!legs.every((l) => countsInTotals(l.confidence))) return { ...base, status: "partly_judged", ...none };

  const total = swapTotalCost({ legs, inputUsd });
  let unexplainedUsd = new D(0);
  for (const l of legs) {
    if (l.unexplainedUsd === null) throw new Error("swapSummary: a judged leg has no unexplained cost");
    unexplainedUsd = unexplainedUsd.plus(dec(l.unexplainedUsd));
  }
  const unexplainedPct = unexplainedUsd.div(inputUsd).mul(100);
  return {
    ...base,
    status: "graded",
    totalCostUsd: total.usd,
    totalCostPct: total.pct,
    unexplainedUsd,
    unexplainedPct,
    grade: legGrade({ unexplainedPct, confidence: "high" }),
  };
}

/** SPEC 4.7: legs grouped by transaction hash, in order of first appearance, each summed. */
export function groupSwaps(a: { legs: SwapLeg[] }): SwapSummary[] {
  const byTx = new Map<string, SwapLeg[]>();
  for (const l of a.legs) byTx.set(l.txHash, [...(byTx.get(l.txHash) ?? []), l]);
  return [...byTx.values()].map((legs) => swapSummary({ legs }));
}

/**
 * SPEC 4.7 "Wallet grade" (owner, 12 Dec 2026): the grade bands applied to Σ unexplained USD ÷ Σ input USD over
 * the wallet's graded swaps (every leg judged), the rule a routed swap's grade already uses. Partly judged swaps
 * and swaps without an input value are left out. Null grade and percent when no swap is graded.
 */
export function walletGrade(a: { swaps: Pick<SwapSummaryInput, "status" | "inputUsd" | "unexplainedUsd">[] }): { grade: Grade | null; pct: D | null; swaps: number } {
  const graded = a.swaps.filter((s) => s.status === "graded");
  let input = new D(0);
  let unexplainedUsd = new D(0);
  for (const s of graded) {
    if (s.inputUsd === null || s.unexplainedUsd === null) throw new Error("walletGrade: a graded swap has no input or unexplained cost");
    input = input.plus(dec(s.inputUsd));
    unexplainedUsd = unexplainedUsd.plus(dec(s.unexplainedUsd));
  }
  if (graded.length === 0 || input.lte(0)) return { grade: null, pct: null, swaps: 0 };
  const pct = unexplainedUsd.div(input).mul(100);
  return { grade: legGrade({ unexplainedPct: pct, confidence: "high" }), pct, swaps: graded.length };
}

/** A swap as `walletGrade` reads it: the engine's figures, or the audit response's numbers. */
export interface SwapSummaryInput {
  status: SwapSummary["status"];
  inputUsd: DecimalInput | null;
  unexplainedUsd: DecimalInput | null;
}

