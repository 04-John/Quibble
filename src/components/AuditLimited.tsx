"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fmtClock } from "./format";
import { SampleReportButton } from "./SampleReportButton";
import { AUDIT_START } from "./last-wallet";

/**
 * Screen 18 Too many requests (and its phone version): the audit route answered `rate_limited` with
 * `retryAfter` seconds (SPEC 7.4). The timer counts down from when this screen mounted; "Audit wallet"
 * stays disabled until it reaches zero, then starts the audit at `retryHref`. Saved reports are not
 * limited (lane A, confirmed live 10 Dec 2026), and the screen says so. "Open a sample report"
 * opens the "Costlier swaps" sample's saved report, which loads without starting an audit.
 */
export function AuditLimited({
  retryAfter,
  retryHref = AUDIT_START,
  onRetry,
}: {
  retryAfter: number;
  retryHref?: string;
  /** On the wallet page itself: start the audit again in place once the timer reaches zero. */
  onRetry?: () => void;
}) {
  const [left, setLeft] = useState(retryAfter);

  useEffect(() => {
    const end = Date.now() + retryAfter * 1000;
    const tick = () => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) clearInterval(id);
    };
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [retryAfter]);

  const ready = left === 0;
  const audit = ready && onRetry ? (
    <button type="button" className="btn pri max-sm:h-12 max-sm:text-[15px]" onClick={onRetry}>
      Audit wallet
    </button>
  ) : ready ? (
    <Link className="btn pri max-sm:h-12 max-sm:text-[15px]" href={retryHref}>
      Audit wallet
    </Link>
  ) : (
    <button type="button" className="btn pri cursor-not-allowed opacity-50 max-sm:h-12 max-sm:text-[15px]" disabled>
      Audit wallet
    </button>
  );

  return (
    <main className="wrap stack g8 pt16 pb16 enter max-sm:gap-4 max-sm:pt-3">
      <section className="card dots stack g5 items-start px-10 py-[72px] max-sm:min-h-[52vh] max-sm:justify-center max-sm:gap-4 max-sm:px-5 max-sm:py-10">
        <span className="row g3">
          {!ready && <span className="pulse" aria-hidden="true" />}
          <span className="num-xl" role="timer" aria-label={`${left} seconds until the next audit`}>
            {fmtClock(left)}
          </span>
        </span>
        <div className="stack g2 max-w-[520px]">
          <h1 className="h1">A short wait before the next audit</h1>
          <p className="lg ink2 max-sm:text-[14.5px]">
            Each new audit loads a lot of trade data, so we limit how many one visitor can start in a minute. You can
            run another when the timer reaches zero.
          </p>
          <p className="sr-only" aria-live="polite">
            {ready ? "You can start another audit now." : ""}
          </p>
        </div>
        <div className="row g2 desk-only">
          {audit}
          <SampleReportButton label="Open a sample report" className="btn" />
          <Link className="btn quiet" href="/costs">
            Browse the index meanwhile
          </Link>
        </div>
        <p className="sm ink3 desk-only">Reports you have already opened still load at once.</p>
      </section>
      <div className="stack g2 phone-only">
        {audit}
        <SampleReportButton label="Open a sample report" className="btn m full" />
        <Link className="btn m full" href="/costs">
          Browse the index meanwhile
        </Link>
        <p className="cap ink3 c pt-1">Reports you have already opened still load at once.</p>
      </div>
    </main>
  );
}
