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
  csvExport: true,
  /** 4. Best-pool comparison. */
  bestPool: false,
  /** 5. Report-card Blink (SPEC 9), or a share image. */
  blink: false,
  /**
   * Pre-trade for any Solana token (owner, 12 Dec 2026, late night; SPEC 4.9 "Any token"): an untracked mint's pools
   * and last 24 hours of trades are fetched on request. Off unless solid by 13 Dec 18:00. Turned on 13 Dec 2026 by the
   * owner for live checks from a GitHub runner; switched off again if any check is wrong or takes over 20 seconds.
   */
  anyTokenPretrade: true,
  /**
   * Token facts on the pre-trade check (owner, 13 Dec 2026; SPEC 4.9 "Token facts"): mint and freeze authority,
   * Token-2022 transfer fee and CoinGecko's honeypot flag. Off if not merged and live by 13 Dec 23:00 UTC.
   */
  tokenFacts: true,
  /**
   * Network fee and tip on the swap evidence page (owner, 13 Dec 2026; SPEC 4.10, `/api/swap-fees`). Off if not merged
   * and live by 13 Dec 23:00 UTC.
   */
  networkFees: true,
  /**
   * "Get your receipt" (owner, 14 Dec 2026): the printed swap receipt on the wallet report and /r/, its PNG at
   * /r/[address]/receipt.png and that PNG as /r/'s og:image. Off unless live and checked by 14 Dec 18:00 UTC, and
   * on in production only after the owner has seen the three sample receipts. Turned on by the owner on 14 Dec 2026
   * after the receipt review (fit, offset line, "under $0.01", wider dialog); off again if not live by 18:30 UTC.
   */
  receiptCard: true,
} as const;

export type Feature = keyof typeof FEATURES;

export function isOn(feature: Feature): boolean {
  return FEATURES[feature];
}
