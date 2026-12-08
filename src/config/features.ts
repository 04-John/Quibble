// Feature flags for the Phase 9 extras (owner, 8 Dec 2026). Each extra is built behind its
// flag, in this order. On 13 Dec (feature freeze) any extra that is not fully working and
// tested stays false, so nothing half-built is visible at submission.
//
// Read on the server only and pass the result down as a prop: flags are not environment
// variables, so nothing new reaches the browser.
export const FEATURES = {
  /** 1. Trade hand-off to Jupiter from the pre-trade check (screens 13, M11). */
  jupiterHandoff: false,
  /** 2. Probable sandwich flag with block-order confirmation (SPEC 4.8; screen 07). */
  sandwichFlag: false,
  /** 3. CSV export of the wallet report. */
  csvExport: false,
  /** 4. Best-pool comparison. */
  bestPool: false,
  /** 5. Report-card Blink (SPEC 9), or a share image. */
  blink: false,
} as const;

export type Feature = keyof typeof FEATURES;

export function isOn(feature: Feature): boolean {
  return FEATURES[feature];
}
