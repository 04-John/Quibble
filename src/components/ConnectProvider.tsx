"use client";

import type { Adapter, WalletName } from "@solana/wallet-adapter-base";
import { useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import { WalletList } from "./WalletList";
import { useToast } from "./ToastProvider";
import { AUDIT_START } from "./last-wallet";

const ConnectContext = createContext<{ open: () => void }>({ open: () => {} });

/** Opens the connect-wallet dialog (screen 03, sheet M2) from any button. */
export function useConnect() {
  return useContext(ConnectContext);
}

/**
 * Holds the connect-wallet dialog. Picking a wallet asks it to connect, which shares the public address
 * only; nothing is ever signed. Once the address arrives, the dialog closes and its audit opens.
 * Mount once, in the root layout, inside WalletProviders.
 */
export function ConnectProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const [pending, setPending] = useState<WalletName | null>(null);
  const { select } = useWallet();
  const router = useRouter();
  const showToast = useToast();
  const open = useCallback(() => setOpen(true), []);
  // Each pick gets a number; closing the dialog moves it on, so a wallet that answers late is ignored.
  const attempt = useRef(0);
  const close = useCallback(() => {
    attempt.current += 1;
    setOpen(false);
    setPending(null);
  }, []);

  // Ask the picked wallet to connect, which shares its public address and nothing else, then open
  // that address's audit.
  const pick = useCallback(
    async (adapter: Adapter) => {
      const id = ++attempt.current;
      setPending(adapter.name);
      select(adapter.name);
      try {
        if (!adapter.connected) await adapter.connect();
        if (id !== attempt.current) return;
        if (!adapter.publicKey) throw new Error("no public key");
        const address = adapter.publicKey.toBase58();
        close();
        router.push(`/wallet/${address}`);
      } catch {
        if (id !== attempt.current) return;
        setPending(null);
        showToast(`${adapter.name} did not connect. Try again, or paste an address instead.`);
      }
    },
    [select, close, router, showToast],
  );

  return (
    <ConnectContext.Provider value={{ open }}>
      {children}
      <Dialog open={isOpen} onClose={close} title="Connect a wallet">
        <p className="pad ink2 pb-3 max-sm:pt-1">
          <span className="desk-only">
            We read your public address and nothing else. You will not be asked to sign, and no funds can move.
          </span>
          <span className="phone-only">We read your public address and nothing else. Nothing is signed.</span>
        </p>
        <WalletList pending={pending} onPick={pick} />
        <div className="row between pad border-t border-line desk-only">
          <span className="sm ink2">Prefer not to connect?</span>
          <Link className="link" href={AUDIT_START} onClick={close}>
            Paste an address instead
          </Link>
        </div>
        <div className="phone-only px-5 pb-5">
          <Link className="btn m full" href={AUDIT_START} onClick={close}>
            Paste an address instead
          </Link>
        </div>
      </Dialog>
    </ConnectContext.Provider>
  );
}
