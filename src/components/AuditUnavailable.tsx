import Link from "next/link";
import type { AuditResponse } from "@/types/api";
import type { UnavailableCause } from "./audit-flow";
import { Icon } from "./Icon";
import { LeadLine } from "./LeadLine";
import { reportLead } from "./leads";
import { SavedAuditStats } from "./SavedAuditStats";
import { WalletHeader } from "./WalletHeader";
import { fmtDayTime } from "./format";
import { AUDIT_START } from "./last-wallet";

/**
 * Screen 17 Data unavailable (and its phone version): the data provider could not be reached (audit
 * job error `upstream_unavailable`, SPEC 8), our own request failed, or new audits are paused (the
 * route's own message); each says so in its own words (owner, 13 Dec 2026). With a saved audit it shows that audit's figures, labelled
 * with the time it was saved; without one, only the notice and the retry button. "Try again" restarts
 * the audit (screen 04); `savedHref` opens the saved report (screen 05).
 */
/**
 * The owner's text when our own request failed (13 Dec 2026): "We couldn't load new trades just now.
 * Nothing is wrong with your wallet. You're seeing the last saved audit." The first sentence is the
 * heading; the third shows only when a saved audit is shown (approved by the owner, 13 Dec 2026).
 */
export const UNAVAILABLE_OURS = ["We couldn't load new trades just now.", "Nothing is wrong with your wallet.", "You're seeing the last saved audit."] as const;

export function AuditUnavailable({
  wallet,
  cause = { kind: "provider" },
  saved,
  savedHref,
  onRetry,
}: {
  wallet: string;
  /** Why it shows; the wording follows (owner, 13 Dec 2026). */
  cause?: UnavailableCause;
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
            {cause.kind === "provider" && (
              <>
                <span className="h3">Live trade data is not reachable right now</span>
                <span className="ink2">
                  We could not load new trades from the data provider. Nothing is wrong with your wallet.
                  {saved ? " You are seeing the last saved audit." : " No earlier audit of this wallet was saved."}
                </span>
              </>
            )}
            {cause.kind === "ours" && (
              <>
                <span className="h3">{UNAVAILABLE_OURS[0]}</span>
                <span className="ink2">
                  {UNAVAILABLE_OURS[1]}
                  {saved && ` ${UNAVAILABLE_OURS[2]}`}
                </span>
              </>
            )}
            {cause.kind === "message" && <span className="h3">{cause.message}</span>}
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
            <LeadLine>{reportLead(saved)}</LeadLine>
            <p className="ink2">As it was when saved. Swaps made since then are not included.</p>
          </div>
          <div className="main">
            <SavedAuditStats summary={saved.summary} />
          </div>
        </section>
      )}

      <div className="row g2 max-sm:flex-col max-sm:items-stretch">
        {saved && savedHref && (
          <Link className="btn pri max-sm:h-12 max-sm:text-[15px]" href={savedHref}>
            Open the saved report
          </Link>
        )}
        <Link className="btn max-sm:h-12 max-sm:text-[15px]" href={AUDIT_START}>
          Audit another wallet
        </Link>
      </div>
    </main>
  );
}
