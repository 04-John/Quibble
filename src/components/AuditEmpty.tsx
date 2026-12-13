import Link from "next/link";
import { fmtDay } from "./format";
import { SampleReportButton } from "./SampleReportButton";
import { WalletHeader } from "./WalletHeader";
import { AUDIT_START } from "./last-wallet";

/**
 * Screen 16 No swaps found (M13 at phone width): the audit finished with no legs. `since` is the start
 * of the audited window (AuditResponse.window.start). "Open a sample report" opens the "Costlier
 * swaps" sample's saved report; the pre-trade link is desktop only, as drawn.
 */
export function AuditEmpty({ wallet, since }: { wallet: string; since: number }) {
  return (
    <main className="wrap stack g8 pt16 pb16 enter max-sm:gap-4 max-sm:pt-3">
      <WalletHeader wallet={wallet} />
      <section className="card dots stack g5 items-start px-10 py-[72px] max-sm:min-h-[56vh] max-sm:justify-center max-sm:gap-4 max-sm:px-5 max-sm:py-10">
        <span className="num-xl ink3">0</span>
        <div className="stack g2 max-w-[520px]">
          <h2 className="h1">No swaps in the last 30 days</h2>
          <p className="lg ink2 max-sm:text-[14.5px]">
            This wallet has not swapped on a Solana DEX we cover since {fmtDay(since)}. Transfers and other activity are
            not audited.
          </p>
        </div>
        <div className="row g2 desk-only">
          <Link className="btn pri" href={AUDIT_START}>
            Try another wallet
          </Link>
          <SampleReportButton label="Open a sample report" className="btn" />
          <Link className="btn quiet" href="/check">
            Check a trade before making it
          </Link>
        </div>
      </section>
      <div className="stack g2 phone-only">
        <Link className="btn pri m full" href={AUDIT_START}>
          Try another wallet
        </Link>
        <SampleReportButton label="Open a sample report" className="btn m full" />
      </div>
    </main>
  );
}
