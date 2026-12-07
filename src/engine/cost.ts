// Total cost (SPEC 4.3) of one leg against its reference price, both in the
// pool's quote token per base token. Percent units: 1.28 means 1.28%.

import { D, dec, type DecimalInput } from "./decimal";
import type { Side } from "./reference";

/**
 * SPEC 4.3: buy (fill − ref) / ref, sell (ref − fill) / ref, × 100.
 * Positive means the trader did worse than the reference; negative is kept, never clipped.
 */
export function totalCostPct(a: { side: Side; fill: DecimalInput; reference: DecimalInput }): D {
  const ref = dec(a.reference);
  if (!ref.gt(0)) throw new Error("reference price must be positive");
  const fill = dec(a.fill);
  const diff = a.side === "buy" ? fill.minus(ref) : ref.minus(fill);
  return diff.div(ref).mul(100);
}
