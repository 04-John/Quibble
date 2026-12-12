import Decimal from "decimal.js";
import { z } from "zod";
import published from "@/data/published/validation.json";
import raw from "../../docs/validation/phase5-2026-12-12.json";
import { ValidationResults } from "@/types/api";
import { fmtCount, fmtDay } from "./format";

/**
 * Screen 15 Validation results (SPEC 10.5) from lane A's published Phase 5 run: `validation.json` for the
 * hand-checked swaps, the property checks, the second method and confidence, and the run's raw results
 * (`docs/validation/phase5-2026-12-12.json`) for the fee-convention check, selected by the publisher's own
 * rule (`scripts/validation-publish.ts`). Every pass and fail is shown as published, failures with their
 * investigation. Nothing here is computed beyond formatting and the publisher's own selection.
 */

export const VALIDATION = ValidationResults.parse(published);

/** The full write-up in the public repository ("Open the full table in the repo"). */
export const VALIDATION_DOC_URL = "https://github.com/04-John/Quibble/blob/main/docs/VALIDATION.md";

/** A share (0 to 1) as the write-up shows it: 0.5698 -> "57.0%". */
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

// The fields of the raw results the fee-convention check uses (validated, not trusted).
const RawPools = z.object({
  pools: z.array(
    z.object({
      pool: z.string(),
      name: z.string().nullable(),
      dex: z.string(),
      feePct: z.number().nullable(),
      collected: z.number().int(),
      convention: z
        .object({ blocks: z.number().int(), medianRawGap: z.number().nullable(), expectedFromFee: z.number().nullable(), medianAfterFee: z.number().nullable() })
        .nullable(),
    }),
  ),
});

/** The publisher's rule: a pool is in the check with at least 50 blocks holding a small buy and a small sell. */
export const CONVENTION_MIN_BLOCKS = 50;

export type ConventionRow = { pool: string; name: string; dex: string; fee: string; blocks: number; rawGap: string; expected: string; after: string; pass: boolean };

/**
 * The fee-convention check (SPEC 4.2): each pool with at least 50 blocks, most blocks first, as section 5
 * of the write-up. A pool does not pass when removing the fee leaves more than a tenth of the gap the fee
 * explains (the publisher's rule for "Open, reported to the owner").
 */
export function conventionRows(data: unknown = raw): ConventionRow[] {
  return RawPools.parse(data)
    .pools.filter((p) => p.convention && p.convention.blocks >= CONVENTION_MIN_BLOCKS)
    .sort((a, b) => b.convention!.blocks - a.convention!.blocks)
    .map((p) => {
      const c = p.convention!;
      const open = c.expectedFromFee !== null && c.medianAfterFee !== null && Math.abs(c.medianAfterFee) > 0.1 * c.expectedFromFee;
      return {
        pool: p.pool,
        name: p.name ?? p.pool,
        dex: p.dex,
        fee: p.feePct === null ? "–" : `${p.feePct}%`,
        blocks: c.blocks,
        rawGap: c.medianRawGap === null ? "–" : pp4(c.medianRawGap),
        expected: c.expectedFromFee === null ? "–" : pp4(c.expectedFromFee),
        after: c.medianAfterFee === null ? "–" : pp4(c.medianAfterFee),
        pass: !open,
      };
    });
}

/**
 * The open fee-convention result in the write-up's words (section 5, "Open, reported to the owner"),
 * built as the publisher builds it; a test checks it matches `docs/VALIDATION.md` exactly. Null when
 * every pool passes.
 */
export function conventionOpenText(data: unknown = raw): string | null {
  const pools = RawPools.parse(data).pools;
  const open = conventionRows(data).filter((r) => !r.pass);
  if (open.length === 0) return null;
  const full = open.map((r) => pools.find((p) => p.pool === r.pool)!);
  const names = full.map((p) => `${p.name ?? p.pool} (${p.dex}, fee ${p.feePct}%, ${fmtCount(p.collected)} trades in the period)`).join("; ");
  return `${names}: removing the fee leaves ${open.map((r) => r.after).join(", ")} of gap, so the check does not pass there. Its buy and sell medians and its median unexplained cost are consistent with the fee read on chain; the likely cause, other trades in the same block moving a thin pool's price between the small buy and sell, is not yet shown.`;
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
