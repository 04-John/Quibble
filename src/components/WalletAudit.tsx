"use client";

import { useEffect, useState } from "react";
import { AuditResponse } from "@/types/api";
import { type AuditView, isSettled, OURS, type UnavailableCause, viewFromJob, viewFromStart } from "./audit-flow";
import { AuditEmpty } from "./AuditEmpty";
import { AuditLimited } from "./AuditLimited";
import { AuditProgress } from "./AuditProgress";
import { AuditUnavailable } from "./AuditUnavailable";
import { WalletReport } from "./WalletReport";

/** About once a second (docs/LANES.md, 9 Dec). */
const POLL_MS = 1000;
/** Polls that fail in a row (network, not an answer) before the page gives up with screen 17. */
const MAX_MISSES = 5;

async function getJson(url: string, signal: AbortSignal): Promise<{ status: number; body: unknown }> {
  const res = await fetch(url, { cache: "no-store", signal });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // A body that is not JSON fails the contract below and shows screen 17.
  }
  return { status: res.status, body };
}

/**
 * The wallet page (`/wallet/[address]`): starts the audit, or opens the saved one; polls the job for
 * screen 04's live count; then shows the report (05), no swaps (16), data unavailable (17) or too many
 * requests (18). Try again on 17 and 18 restarts it in place. On 17 the wallet's last saved audit is read
 * from `GET /api/audit/latest` (which never starts an audit) and shown with the time it was saved; its
 * full report opens at `/r/[address]`.
 */
export function WalletAudit({ wallet, csvExport = false, receipt = false }: { wallet: string; csvExport?: boolean; receipt?: boolean }) {
  const [view, setView] = useState<AuditView>({ kind: "starting" });
  const [run, setRun] = useState(0);
  const [saved, setSaved] = useState<AuditResponse | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let misses = 0;
    let savedAsked = false;

    // Screen 17 with the last saved audit, when there is one; a failed read leaves the notice alone.
    const unavailable = (cause: UnavailableCause = OURS) => {
      setView({ kind: "unavailable", cause });
      if (savedAsked) return;
      savedAsked = true;
      fetch(`/api/audit/latest?address=${encodeURIComponent(wallet)}`, { cache: "no-store", signal: ctrl.signal })
        .then(async (res) => {
          const parsed = AuditResponse.safeParse(res.ok ? await res.json() : null);
          if (parsed.success) setSaved(parsed.data);
        })
        .catch(() => {});
    };
    const show = (next: AuditView) => (next.kind === "unavailable" ? unavailable(next.cause) : setView(next));

    const poll = async (jobId: string) => {
      try {
        const res = await getJson(`/api/audit/jobs/${encodeURIComponent(jobId)}`, ctrl.signal);
        misses = 0;
        const next: AuditView = res.status === 200 ? viewFromJob(res.body) : { kind: "unavailable", cause: OURS };
        show(next);
        if (!isSettled(next)) timer = setTimeout(() => poll(jobId), POLL_MS);
      } catch {
        if (ctrl.signal.aborted) return;
        misses += 1;
        if (misses >= MAX_MISSES) unavailable();
        else timer = setTimeout(() => poll(jobId), POLL_MS * 2);
      }
    };

    (async () => {
      try {
        const res = await getJson(`/api/audit?address=${encodeURIComponent(wallet)}`, ctrl.signal);
        const { view: first, jobId } = viewFromStart(res.status, res.body);
        show(first);
        if (jobId) await poll(jobId);
      } catch {
        if (!ctrl.signal.aborted) unavailable();
      }
    })();

    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [wallet, run]);

  const retry = () => {
    setView({ kind: "starting" });
    setRun((n) => n + 1);
  };

  switch (view.kind) {
    case "starting":
      return <AuditProgress wallet={wallet} job={null} />;
    case "progress":
      return <AuditProgress wallet={wallet} job={view.job} />;
    case "report":
      return <WalletReport audit={view.audit} csvExport={csvExport} receipt={receipt} />;
    case "empty":
      return <AuditEmpty wallet={wallet} since={view.audit.window.start} />;
    case "limited":
      return <AuditLimited retryAfter={view.retryAfter} onRetry={retry} />;
    case "unavailable":
      return <AuditUnavailable wallet={wallet} cause={view.cause} saved={saved} savedHref={`/r/${wallet}`} onRetry={retry} />;
  }
}
