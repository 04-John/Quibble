import { Suspense } from "react";
import { AddressForm } from "./AddressForm";
import { AuditSamples } from "./AuditSamples";
import { ConnectButton } from "./ConnectButton";
import { Icon } from "./Icon";

const ERROR_ID = "audit-address-error";

/**
 * /audit's start page, inside the app (owner, 13 Dec 2026): paste a wallet address, or connect one, or
 * open one of the three sample wallets. `invalid` is the text of an address that was rejected.
 */
export function AuditStart({ invalid }: { invalid: string | null }) {
  return (
    <main className="wrap stack g10 pt16 pb16 enter max-sm:gap-6 max-sm:pt-3">
      <section className="stack g5 max-w-[640px] max-sm:gap-4">
        <span className="label">Audit</span>
        <h1 className="title">What did your swaps really cost?</h1>
        <p className="lg ink2">Paste a Solana wallet address to see what each of its recent swaps cost beyond the fee and the price impact.</p>
        <AddressForm action="/audit" defaultValue={invalid ?? undefined} invalid={invalid !== null} visibleLabel errorId={ERROR_ID}>
          {invalid !== null && (
            <div id={ERROR_ID} role="alert" className="row g2 reveal items-start flex-nowrap pt-1">
              <Icon name="info" size={16} className="mt-[3px] flex-none" />
              <span className="grow">
                <b className="font-semibold">That is not a Solana address.</b>{" "}
                <span className="ink2">An address is 32 to 44 letters and numbers, with no dashes or spaces.</span>
              </span>
            </div>
          )}
        </AddressForm>
        <span className="row g3 sm ink2">
          Read-only. Nothing is signed.
          <ConnectButton label="Connect wallet instead" />
        </span>
      </section>
      <Suspense fallback={null}>
        <AuditSamples />
      </Suspense>
    </main>
  );
}
