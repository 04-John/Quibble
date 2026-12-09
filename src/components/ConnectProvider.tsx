"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useState } from "react";
import { Dialog } from "./Dialog";

const ConnectContext = createContext<{ open: () => void }>({ open: () => {} });

/** Opens the connect-wallet dialog (screen 03, sheet M2) from any button. */
export function useConnect() {
  return useContext(ConnectContext);
}

/**
 * Holds the connect-wallet dialog. It reads the public address only; nothing is ever signed.
 * Mount once, in the root layout.
 */
export function ConnectProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const open = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  return (
    <ConnectContext.Provider value={{ open }}>
      {children}
      <Dialog open={isOpen} onClose={close} title="Connect a wallet">
        <p className="pad ink2 pb-3">
          We read your public address and nothing else. You will not be asked to sign, and no funds can move.
        </p>
        <div className="row between pad border-t border-line">
          <span className="sm ink2">Prefer not to connect?</span>
          <Link className="link" href="/" onClick={close}>
            Paste an address instead
          </Link>
        </div>
      </Dialog>
    </ConnectContext.Provider>
  );
}
