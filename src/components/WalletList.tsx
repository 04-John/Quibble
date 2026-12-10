"use client";

import { WalletReadyState, type Adapter, type WalletName } from "@solana/wallet-adapter-base";
import { useWallet } from "@solana/wallet-adapter-react";
import { Icon } from "./Icon";
import { KNOWN_WALLETS } from "./known-wallets";

/**
 * The wallet list in the connect dialog (03, M2): wallets found in this browser first, each a button
 * that asks the wallet for its public address; then the common ones that are not installed, each a
 * link to its own site.
 */
export function WalletList({ pending, onPick }: { pending: WalletName | null; onPick: (adapter: Adapter) => void }) {
  const { wallets } = useWallet();
  const found = wallets.filter((w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable);
  const missing = KNOWN_WALLETS.filter((k) => !found.some((w) => w.adapter.name === k.name));

  return (
    <div className="rows border-t border-line max-sm:mx-5 max-sm:mb-4 max-sm:rounded-2xl max-sm:border max-sm:overflow-hidden">
      {found.map(({ adapter }) => (
        <button
          key={adapter.name}
          type="button"
          className="opt w-full text-left"
          onClick={() => onPick(adapter)}
          disabled={pending !== null}
          aria-busy={pending === adapter.name || undefined}
        >
          <b aria-hidden="true">{adapter.name.charAt(0)}</b>
          <span className="grow h3">{adapter.name}</span>
          {pending === adapter.name ? (
            <span className="tag">Connecting</span>
          ) : (
            <>
              <span className="tag sig desk-only">Detected</span>
              <span className="tag sig phone-only">Installed</span>
            </>
          )}
        </button>
      ))}
      {missing.map((w) => (
        <a key={w.name} className="opt" href={w.url} target="_blank" rel="noreferrer">
          <b aria-hidden="true">{w.name.charAt(0)}</b>
          <span className="grow h3">
            {w.name}
            <span className="sr-only">, not installed, opens its website</span>
          </span>
          <span className="cap ink3 desk-only" aria-hidden="true">
            Not installed
          </span>
          <Icon name="chevron" size={14} className="phone-only" />
        </a>
      ))}
    </div>
  );
}
