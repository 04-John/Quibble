// One Decimal configuration for the whole engine (CLAUDE.md rule 6): 50
// significant digits, as in the hand-check notebook, so rounding never
// approaches the 0.01 percentage-point tolerance.
import Decimal from "decimal.js";

export const D = Decimal.clone({ precision: 50, rounding: Decimal.ROUND_HALF_EVEN });
export type D = InstanceType<typeof D>;

/** Any decimal input the engine accepts: a string from the API, a number, or a Decimal of any configuration. */
export type DecimalInput = string | number | Decimal | D;

/** A clone's instances are not `instanceof Decimal`, so every object goes through its exact string form. */
export function dec(x: DecimalInput): D {
  return new D(typeof x === "object" ? x.toString() : x);
}

/** Median of a list; the mean of the two middle values when the count is even. Null when empty. */
export function median(values: DecimalInput[]): D | null {
  if (values.length === 0) return null;
  const v = values.map(dec).sort((a, b) => a.comparedTo(b));
  const n = v.length;
  return n % 2 ? v[(n - 1) / 2] : v[n / 2 - 1].plus(v[n / 2]).div(2);
}
