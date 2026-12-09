import Link from "next/link";
import { AddressForm } from "./AddressForm";
import { ConnectButton } from "./ConnectButton";
import { Icon } from "./Icon";
import { PageTransition } from "./PageTransition";
import { PublicShell } from "./PublicShell";

const ERROR_ID = "address-error";

/**
 * Screen 02 Home, invalid address: the text the user entered, marked, with the reason and two ways on.
 * "Open a sample report" joins once real saved sample audits exist (hard rule 2).
 */
export function HomeInvalid({ value }: { value: string }) {
  return (
    <PublicShell>
      <PageTransition>
        <main className="wrap stack g16 pt24 pb16 max-sm:gap-8 max-sm:pt-3">
          <section className="stack g6 max-w-[640px] max-sm:gap-5">
            <span className="label">Solana · execution audit</span>
            <h1 className="display max-sm:text-[27px] max-sm:leading-[1.15] max-sm:tracking-[-0.02em]">
              What did your swaps really cost?
            </h1>
            <AddressForm defaultValue={value} invalid visibleLabel errorId={ERROR_ID}>
              <div id={ERROR_ID} role="alert" className="row g2 reveal items-start flex-nowrap pt-1">
                <Icon name="info" size={16} className="mt-[3px] flex-none" />
                <span className="grow">
                  <b className="font-semibold">That is not a Solana address.</b>{" "}
                  <span className="ink2">
                    An address is 32 to 44 letters and numbers, with no dashes or spaces. Check it and try again, or
                    connect your wallet.
                  </span>
                </span>
              </div>
            </AddressForm>
            <div className="row g2 max-sm:flex-col max-sm:items-stretch">
              <Link className="btn" href="/">
                Clear
              </Link>
              <ConnectButton label="Connect wallet instead" />
            </div>
          </section>
        </main>
      </PageTransition>
    </PublicShell>
  );
}
