// One Decimal configuration for the whole engine (CLAUDE.md rule 6): 50
// significant digits, as in the hand-check notebook, so rounding never
// approaches the 0.01 percentage-point tolerance.
import Decimal from "decimal.js";

export const D = Decimal.clone({ precision: 50, rounding: Decimal.ROUND_HALF_EVEN });
export type D = InstanceType<typeof D>;

/** Any decimal input the engine accepts: a string from the API, a number, or a Decimal of any configuration. */
export type DecimalInput = string | number | Decimal | D;

/**
 * A clone's instances are not `instanceof Decimal`, so any other Decimal goes through its
 * exact string form. The engine's own decimals are immutable and already in this
 * configuration, so they are returned as they are (re-parsing them gave the same value).
 */
export function dec(x: DecimalInput): D {
  if (x instanceof D) return x;
  return new D(typeof x === "object" ? String(x) : x);
}

/** Median of a list; the mean of the two middle values when the count is even. Null when empty. */
export function median(values: DecimalInput[]): D | null {
  if (values.length === 0) return null;
  const v = sortDecimals(values.map(dec));
  const n = v.length;
  return n % 2 ? v[(n - 1) / 2] : v[n / 2 - 1].plus(v[n / 2]).div(2);
}

/**
 * Ascending exact order, fast: by each value's nearest double first, then exact comparison inside
 * runs of equal doubles. Rounding to the nearest double never reverses two values (a < b gives
 * double(a) <= double(b)), so only ties can be out of order, and those are settled exactly.
 */
function sortDecimals(v: D[]): D[] {
  const keyed = v.map((d) => ({ d, n: d.toNumber() }));
  keyed.sort((a, b) => a.n - b.n);
  const out = keyed.map((x) => x.d);
  for (let i = 0; i < keyed.length; ) {
    let j = i + 1;
    while (j < keyed.length && keyed[j].n === keyed[i].n) j++;
    if (j - i > 1) out.splice(i, j - i, ...out.slice(i, j).sort((a, b) => a.comparedTo(b)));
    i = j;
  }
  return out;
}
