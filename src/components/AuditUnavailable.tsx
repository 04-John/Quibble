import Link from "next/link";
import type { AuditResponse } from "@/types/api";
import { Icon } from "./Icon";
import { SummaryStats } from "./SummaryStats";
import { WalletHeader } from "./WalletHeader";
import { fmtDayTime, fmtUsd } from "./format";
import { EXTRA_COST } from "./terms";

/**
 * Screen 17 Data unavailable (and its phone version): the data provider could not be reached (audit
 * job error `upstream_unavailable`, SPEC 8). With a saved audit it shows that audit's figures, labelled
 * with the time it was saved; without one, only the notice and the retry button. "Try again" restarts
 * the audit (screen 04); `savedHref` opens the saved report (screen 05).
 */
export function AuditUnavailable({
  wallet,
  saved,
  savedHref,
  onRetry,
}: {
  wallet: string;
  saved: AuditResponse | null;
  savedHref?: string;
  /** On the wallet page itself: restart the audit in place (a link to the same URL would not). */
  onRetry?: () => void;
}) {
  const retry = `/wallet/${wallet}`;
  return (
    <main className="wrap stack g8 pt16 pb16 enter max-sm:gap-4 max-sm:pt-3">
      <WalletHeader wallet={wallet} />

      <section className="card row g4 top flex-nowrap max-sm:flex-col max-sm:gap-3" role="alert">
        <span className="row g4 top flex-nowrap grow">
          <Icon name="warning" size={18} className="mt-[2px] flex-none" />
          <span className="grow stack g1">
            <span className="h3">Live trade data is not reachable right now</span>
            <span className="ink2">
              We could not load new trades from the data provider. Nothing is wrong with your wallet.
              {saved ? " You are seeing the last saved audit." : " No earlier audit of this wallet was saved."}
            </span>
          </span>
        </span>
        {onRetry ? (
          <button type="button" className={`btn flex-none max-sm:h-12 max-sm:self-stretch max-sm:text-[15px] ${saved ? "" : "pri"}`} onClick={onRetry}>
            Try again
          </button>
        ) : (
          <Link className={`btn flex-none max-sm:h-12 max-sm:self-stretch max-sm:text-[15px] ${saved ? "" : "pri"}`} href={retry}>
            Try again
          </Link>
        )}
      </section>

      {saved && (
        <section className="split g6 end max-sm:gap-4" aria-label="Last saved audit">
          <div className="side stack g2">
            <span className="label">Last saved · {fmtDayTime(saved.createdAt)}</span>
            <span className="num-xl">
              {saved.summary.totalUnexplainedUsd === null ? "Not judged" : fmtUsd(saved.summary.totalUnexplainedUsd)}
            </span>
            <p className="ink2">{EXTRA_COST} at the time it was saved. Swaps made since then are not included.</p>
          </div>
          <div className="main">
            <SummaryStats summary={saved.summary} />
          </div>
        </section>
      )}

      <div className="row g2 max-sm:flex-col max-sm:items-stretch">
        {saved && savedHref && (
          <Link className="btn pri max-sm:h-12 max-sm:text-[15px]" href={savedHref}>
            Open the saved report
          </Link>
        )}
        <Link className="btn max-sm:h-12 max-sm:text-[15px]" href="/">
          Audit another wallet
        </Link>
      </div>
    </main>
  );
}
