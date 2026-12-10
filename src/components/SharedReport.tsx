import Link from "next/link";
import type { AuditResponse } from "@/types/api";
import { costliestSwaps } from "./costliest";
import { fmtDay, fmtPct, fmtShortTime, fmtUsd, shortAddress } from "./format";
import { LegGrade } from "./LegGrade";
import { PublicShell } from "./PublicShell";
import { swapCountText, windowDays } from "./ShareCard";
import { SummaryStats } from "./SummaryStats";

/**
 * 09 Shared report card (`/r/[address]`): what someone sees from a shared link. The total unexplained
 * cost, the summary strip and the costliest swaps (owner, 10 Dec 2026), then the way to audit one's
 * own wallet. The wallet-wide cost bar joins when the summary carries the fee, impact and unexplained
 * USD summed over judged legs (owner, 10 Dec 2026; a contract change for lane A).
 */
export function SharedReport({ audit }: { audit: AuditResponse }) {
  const total = audit.summary.totalUnexplainedUsd;
  const costly = costliestSwaps(audit);
  return (
    <PublicShell
      topBar={{
        links: false,
        cta: (
          <Link className="btn pri" href="/">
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
        </div>

        <section className="card dots stack g5 p-10 max-sm:p-[18px]" aria-label="Report card">
          <span className="label">Unexplained cost</span>
          <span className="num-xl !text-[96px] !leading-[96px] max-sm:!text-[48px] max-sm:!leading-[52px]">
            {total === null ? "Not judged" : fmtUsd(total)}
          </span>
          <p className="lg ink2">
            Paid beyond pool fees and expected price impact, across {swapCountText(audit)} on Solana.
          </p>
        </section>

        <SummaryStats summary={audit.summary} />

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
            <Link className="btn pri big max-sm:w-full" href="/">
              Audit your wallet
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
