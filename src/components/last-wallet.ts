import { isSolanaAddress } from "./address";

/** Where this browser keeps the last wallet report it opened (owner, 13 Dec 2026: "Audit" returns to it). */
export const LAST_WALLET_KEY = "quibble:last-wallet";

/** The in-app start page, never redirected: "Audit another wallet" and the like lead here. */
export const AUDIT_START = "/audit?new=1";

type Store = Pick<Storage, "getItem" | "setItem">;
const browserStore = (): Store | null => (typeof window === "undefined" ? null : window.localStorage);

/** The last wallet report this browser opened, or null when none is kept, the value is not an address, or storage is blocked. */
export function readLastWallet(store: () => Store | null = browserStore): string | null {
  try {
    const v = store()?.getItem(LAST_WALLET_KEY)?.trim() ?? null;
    return v && isSolanaAddress(v) ? v : null;
  } catch {
    return null; // storage blocked (private mode, disabled cookies): carry on without it
  }
}

/** Keeps a wallet whose report was opened; silently does nothing when storage is blocked or full. */
export function rememberWallet(address: string, store: () => Store | null = browserStore): void {
  if (!isSolanaAddress(address)) return;
  try {
    store()?.setItem(LAST_WALLET_KEY, address);
  } catch {
    // blocked or full: nothing to remember
  }
}

/**
 * Where "Audit" (/audit) goes (owner, 13 Dec 2026): the last wallet report this browser opened, else the
 * connected wallet's report, else nowhere (null: the start page shows). `fresh` (the start page was asked
 * for, or an address was rejected) always shows the start page. Opening a report is only a navigation:
 * /audit never starts an audit itself.
 */
export function auditTarget(a: { fresh: boolean; last: string | null; connected: string | null }): string | null {
  if (a.fresh) return null;
  if (a.last) return `/wallet/${a.last}`;
  if (a.connected && isSolanaAddress(a.connected)) return `/wallet/${a.connected}`;
  return null;
}
