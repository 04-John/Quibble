import Link from "next/link";
import type { AuditResponse } from "@/types/api";
import { costliestSwaps } from "./costliest";
import { CostBar } from "./CostBar";
import { isEarlierMethod } from "@/engine/method-version";
import { fmtDay, fmtPct, fmtShortTime, fmtUsd, fmtUsdSigned, shortAddress } from "./format";
import { LegGrade } from "./LegGrade";
import { PublicShell } from "./PublicShell";
import { Grade } from "./Grade";
import { LeadLine } from "./LeadLine";
import { reportLead, walletGradeNote } from "./leads";
import { coverageText, feeIsLowerBound } from "./report-data";
import { swapCountText, windowDays } from "./ShareCard";
import { EXTRA_COST, EXTRA_COST_TIP } from "./terms";
import { AUDIT_START } from "./last-wallet";
import { ReceiptButton } from "./ReceiptButton";

/**
 * 09 Shared report card (`/r/[address]`): what someone sees from a shared link. As the report reads
 * (owner, 13 Dec 2026): the wallet grade beside the first sentence (about "this wallet"), the extra cost
 * and coverage, with no peer rank; then the costliest swaps (owner, 10 Dec 2026) and the way to audit one's
 * own wallet, with the wallet-wide cost bar from the fee, impact and unexplained USD summed over
 * judged legs (owner, 10 Dec 2026), when the audit records them.
 */
/** `receipt`: "Get your receipt" (owner, 14 Dec 2026), shown while the `receiptCard` flag is on. */
export function SharedReport({ audit, receipt = false }: { audit: AuditResponse; receipt?: boolean }) {
  const total = audit.summary.totalUnexplainedUsd;
  const costly = costliestSwaps(audit);
  // The wallet-wide cost bar: fee, impact and unexplained USD summed over judged legs (owner, 10 Dec 2026).
  const s = audit.summary;
  const bar =
    s.totalFeeUsd !== null && s.totalImpactUsd !== null && s.totalUnexplainedUsd !== null
      ? { feePct: s.totalFeeUsd, impactPct: s.totalImpactUsd, unexplainedPct: s.totalUnexplainedUsd }
      : null;
  return (
    <PublicShell
      topBar={{
        links: false,
        cta: (
          <Link className="btn pri" href={AUDIT_START}>
            Audit your own wallet
          </Link>
        ),
      }}
    >
      <main className="wrap narrow stack g8 pt16 pb16 enter max-sm:gap-5 max-sm:pt-2">
        <div className="stack g2 items-center text-center">
          <span className="label">
            Shared report · {windowDays(audit)} days to {fmtDay(audit.window.end)}
          </span>
          <h1 className="num-lg" title={audit.wallet}>
            {shortAddress(audit.wallet)}
          </h1>
          {isEarlierMethod(audit) && <span className="sm ink2">Made with an earlier version of the method.</span>}
        </div>

        {/* As the report reads (owner, 13 Dec 2026): wallet grade and first sentence, extra cost, coverage; no peer rank. */}
        <section className="card dots stack g5 p-10 max-sm:p-[18px]" aria-label="Report card">
          <div className="row g4 top flex-nowrap max-sm:gap-3">
            {s.walletGrade !== null && (
              <span className="stack items-center gap-1 shrink-0">
                <Grade grade={s.walletGrade} size="xl" label="Wallet grade" title={walletGradeNote(s) ?? undefined} />
                <span className="cap ink2">Wallet grade</span>
              </span>
            )}
            <LeadLine>{reportLead(audit, "wallet")}</LeadLine>
          </div>
          <span className="label" title={EXTRA_COST_TIP}>
            {EXTRA_COST}, {swapCountText(audit)}
          </span>
          <span className={`num-xl !text-[96px] !leading-[96px] max-sm:!text-[48px] max-sm:!leading-[52px] ${total !== null && total <= -0.005 ? "!text-on-hero-green" : ""}`}>
            {total === null ? "Not judged" : fmtUsdSigned(total)}
          </span>
          {bar && (
            <>
              <CostBar {...bar} size="headline" onHero />
              <span className="row g4 sm ink2">
                <span>
                  <span className="sw k-fee" />
                  Pool fees{feeIsLowerBound(audit.legs) ? ", at least" : ""}
                </span>
                <span>
                  <span className="sw k-imp" />
                  Expected impact
                </span>
                <span>
                  <span className="sw k-un" />
                  {EXTRA_COST}
                </span>
              </span>
            </>
          )}
          <p className="ink2" data-coverage="">
            {coverageText(s)}
          </p>
        </section>

        {receipt && (
          <div className="row justify-center">
            <ReceiptButton audit={audit} className="btn pri big max-sm:w-full" />
          </div>
        )}

        <section className="card flush" aria-label="Costliest swaps">
          <div className="head">
            <h2 className="h2">Costliest swaps</h2>
          </div>
          {costly.length === 0 ? (
            <p className="pad sm ink2">No swaps cost more than expected</p>
          ) : (
            <div className="rows">
              {costly.map(({ swap, pair }) => (
                <div key={swap.txHash} className="tr grid-cols-[112px_1fr_auto_44px] max-sm:grid-cols-[1fr_auto_36px] max-sm:gap-x-3">
                  <span className="mono sm ink2 max-sm:hidden">{fmtShortTime(swap.timestamp)}</span>
                  <span className="stack">
                    <span className="h3">{pair}</span>
                    <span className="mono cap ink2 phone-only">{fmtShortTime(swap.timestamp)}</span>
                  </span>
                  <span className="mono sm r whitespace-nowrap">
                    {swap.unexplainedPct === null ? "" : `${fmtPct(swap.unexplainedPct) === "0.00%" ? "" : "+"}${fmtPct(swap.unexplainedPct)} · `}
                    {fmtUsd(swap.unexplainedUsd)}
                  </span>
                  <LegGrade grade={swap.grade} />
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="stack g4 items-center text-center">
          <h2 className="h2">What did your swaps cost?</h2>
          <div className="row g3 justify-center max-sm:w-full max-sm:flex-col">
            <Link className="btn pri big max-sm:w-full" href={AUDIT_START}>
              Audit your own wallet
            </Link>
            <Link className="btn quiet big max-sm:w-full" href="/method">
              How this is calculated
            </Link>
          </div>
        </div>
      </main>
    </PublicShell>
  );
}
