import Decimal from "decimal.js";
import published from "@/data/published/validation.json";
import { ValidationResults } from "@/types/api";
import { fmtDay } from "./format";

/**
 * Screen 15 Validation results (SPEC 10.5) from lane A's published Phase 5 run: `validation.json` for the
 * hand-checked swaps, the property checks, the second method, the fee-convention check and confidence. Every pass and fail is shown as published, failures with their
 * investigation. Nothing here is computed beyond formatting and the publisher's own selection.
 */

export const VALIDATION = ValidationResults.parse(published);

/** The full write-up in the public repository ("Open the full table in the repo"). */
export const VALIDATION_DOC_URL = "https://github.com/04-John/Quibble/blob/main/docs/VALIDATION.md";

/** A share (0 to 1) as the write-up shows it: 0.5698 -> "57.0%". */
/** A published tiny number such as "2.2e-47" as "2.2 × 10⁻⁴⁷"; any other text as it is. */
export function fmtTiny(text: string): string {
  const m = /^(-?\d+(?:\.\d+)?)e(-?\d+)$/i.exec(text.trim());
  if (!m) return text;
  const sup: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
  return `${m[1]} × 10${[...m[2]].map((c) => sup[c]).join("")}`;
}

/**
 * A published check's detail as the page shows it (owner, 13 Dec 2026): a percentage-point figure written
 * with more than 3 decimals is shown with 3, a true minus when below zero, and no sign on zero, so
 * "median -0.000000 pp" reads "median 0.000 pp". Other text, criteria such as "within 0.01 pp"
 * included, is left as published.
 */
export function fmtDetail(text: string): string {
  return text.replace(/(^|[^\d.])(-?)(\d+\.\d{4,}) pp\b/g, (_, pre: string, minus: string, digits: string) => {
    const shown = new Decimal(digits).toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toFixed(3);
    return `${pre}${minus && shown !== "0.000" ? "\u2212" : ""}${shown} pp`;
  });
}

/** The low ("Not judged") audited legs as a count, and how many of them got a peer verdict, by band. */
export function lowWithVerdict(c: ValidationResults["confidence"]): { low: number; legs: number; cheaper: number; inLine: number; costlier: number } | null {
  const v = c.auditedLowWithPeerVerdict;
  if (!v) return null;
  return { low: new Decimal(c.auditedLow).times(c.auditedLegs).toDecimalPlaces(0).toNumber(), ...v };
}

export const fmtShare1 = (x: number) => `${new Decimal(x).times(100).toFixed(1)}%`;

/** A percent as the write-up shows it, four decimals: 0.254118 -> "0.2541%". */
const pct4 = (x: number) => `${new Decimal(x).toFixed(4)}%`;

/** A gap in percentage points as the write-up shows it: "3.0917 pp". */
const pp4 = (x: number) => `${new Decimal(x).toFixed(4)} pp`;

/** The run's dates: "Run on 12 Dec 2026, over 5 Dec to 11 Dec". */
export function runLine(v: ValidationResults = VALIDATION): string {
  const day = (d: string) => fmtDay(Date.parse(`${d}T00:00:00Z`) / 1000);
  return `Run on ${fmtDay(Date.parse(v.computedAt) / 1000)}, over trades from ${day(v.days.from).replace(/ \d{4}$/, "")} to ${day(v.days.to)}`;
}

export type HandRow = { id: string; label: string; tx: string; txShort: string; byHand: string; engine: string; match: boolean };

/** The hand-checked swaps, every row as published ("Not judged" where neither side gives a figure). */
export function handRows(v: ValidationResults = VALIDATION): HandRow[] {
  return v.handChecked.rows.map((r) => ({
    id: r.id,
    label: r.label,
    tx: r.txHash,
    txShort: `${r.txHash.slice(0, 4)}…${r.txHash.slice(-4)}`,
    byHand: r.byHandPct === null ? "Not judged" : pct4(r.byHandPct),
    engine: r.enginePct === null ? "Not judged" : pct4(r.enginePct),
    match: r.match,
  }));
}

/**
 * The second method's explanation, word for word from `docs/VALIDATION.md` section 3 (a test checks it
 * is still there): why agreement is low where the fee is 0.1% or more.
 */
export const CROSS_CHECK_NOTE =
  "A candle closes on a trade's fill, fee included, while a prior-trade reference has the fee removed, so pools with a fee near or above 0.1% differ by about their fee even when both are right.";

/** The publisher's rule: a pool is in the check with at least 50 blocks holding a small buy and a small sell. */
export const CONVENTION_MIN_BLOCKS = 50;

export type ConventionRow = { pool: string; name: string; dex: string; fee: string; blocks: number; rawGap: string; expected: string; after: string; pass: boolean };

/**
 * The fee-convention check (SPEC 4.2), as published in `validation.json` (`feeConvention`, lane A, 12 Dec
 * 2026): each pool with at least 50 blocks, most blocks first, as section 5 of the write-up, with the
 * publisher's pass or fail.
 */
export function conventionRows(v: ValidationResults = VALIDATION): ConventionRow[] {
  return (v.feeConvention?.rows ?? []).map((r) => ({
    pool: r.pool,
    name: r.name ?? r.pool,
    dex: r.dex,
    fee: r.feePct === null ? "–" : `${r.feePct}%`,
    blocks: r.blocks,
    rawGap: r.rawGapPp === null ? "–" : pp4(r.rawGapPp),
    expected: r.expectedFromFeePp === null ? "–" : pp4(r.expectedFromFeePp),
    after: r.afterFeePp === null ? "–" : pp4(r.afterFeePp),
    pass: r.pass,
  }));
}

export type ConventionNote = { pool: string; lead: string; text: string };

/**
 * Each failing pool's finding in the write-up's words (section 5: `lead` is bold there); a test checks
 * they match `docs/VALIDATION.md` exactly. Empty when every pool passes.
 */
export function conventionNotes(v: ValidationResults = VALIDATION): ConventionNote[] {
  return v.feeConvention?.notes ?? [];
}

/** The headline counts, for screen 15's stats and screen 10's validation card. */
export function validationCounts(v: ValidationResults = VALIDATION) {
  const passing = v.properties.filter((p) => p.pass).length;
  const conv = conventionRows();
  return {
    hand: `${v.handChecked.matched} of ${v.handChecked.swaps}`,
    properties: `${passing} of ${v.properties.length}`,
    failing: v.properties.filter((p) => !p.pass).map((p) => p.name),
    crossRate: v.crossCheck.agreeRate === null ? null : fmtShare1(v.crossCheck.agreeRate),
    cross: `${v.crossCheck.agree} of ${v.crossCheck.withCandle}`,
    convention: `${conv.filter((r) => r.pass).length} of ${conv.length}`,
    conventionFailing: conv.filter((r) => !r.pass).map((r) => r.name),
  };
}
