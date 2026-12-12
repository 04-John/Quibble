/**
 * The method's version, stamped on every saved audit (owner, 12 Dec 2026). Raise it whenever a change
 * alters what an audit says about a swap. An audit saved under an older version is re-run when a new
 * audit may start, and otherwise shown with "Made with an earlier version of the method".
 *
 * 1. Every audit saved before stamping (they carry no version).
 * 2. 12 Dec 2026: pools with a Token-2022 transfer-fee token are "Not judged: pool fee unverified"
 *    (SPEC 4.4), and a one-second candle reference in a pool with a fee of 0.1% or more is "Not judged:
 *    reference from a candle in a high-fee pool" (SPEC 4.2, 4.6).
 */
export const METHOD_VERSION = 2;

/** Saved audits without a version were made before stamping. */
export const UNSTAMPED_METHOD_VERSION = 1;

/** True when an audit was made with an earlier version of the method than this one. */
export function isEarlierMethod(a: { methodVersion: number }, current: number = METHOD_VERSION): boolean {
  return a.methodVersion < current;
}
