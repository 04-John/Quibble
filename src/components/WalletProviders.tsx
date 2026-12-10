"use client";

import { WalletProvider } from "@solana/wallet-adapter-react";
import type { Adapter } from "@solana/wallet-adapter-base";

// No adapters are listed: wallets that follow the Wallet Standard (Phantom, Solflare, Backpack and
// others) announce themselves and are found in the browser. No RPC connection is opened.
const WALLETS: Adapter[] = [];

/**
 * The Solana wallet context, for the connect dialog only. It never connects on its own and the app
 * only ever reads the public key: nothing is signed and no transaction is sent.
 */
export function WalletProviders({ children }: { children: React.ReactNode }) {
  return (
    <WalletProvider wallets={WALLETS} autoConnect={false} localStorageKey="quibble-wallet">
      {children}
    </WalletProvider>
  );
}
