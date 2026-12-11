// Peer verdict gap (owner, 10 Dec 2026; SPEC 4.5): how a swap's execution compares with the median
// of its peers in the same pool, on the ratio R = fill ÷ reference. A peer group sharing the pool's
// fee cancels it: with the fee unknown, R is taken against the reference trade's raw fill, and the
// fee factor (1 − f)^(∓1) is the same for every trade whose reference trade is on the same side,
// so it divides out of the gap exactly. Percent units; positive means costlier than the peers.

import { D, dec, median, type DecimalInput } from "./decimal";
import type { Side } from "./reference";

/**
 * SPEC 4.5 peer verdict gap: buy R_swap ÷ median(R_peers) − 1; sell median(R_peers) ÷ R_swap − 1
 * (a higher buy fill, or a lower sell fill, is costlier), in percent. Null with no peers.
 */
export function peerGapPct(a: { side: Side; ratio: DecimalInput; peerRatios: DecimalInput[] }): D | null {
  const med = median(a.peerRatios);
  if (med === null) return null;
  const own = dec(a.ratio);
  return (a.side === "buy" ? own.div(med) : med.div(own)).minus(1).mul(new D(100));
}
