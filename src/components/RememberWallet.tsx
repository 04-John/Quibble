"use client";

import { useEffect } from "react";
import { rememberWallet } from "./last-wallet";

/** Records the wallet whose report is open, for "Audit" to return to (owner, 13 Dec 2026). Renders nothing. */
export function RememberWallet({ wallet }: { wallet: string }) {
  useEffect(() => rememberWallet(wallet), [wallet]);
  return null;
}
