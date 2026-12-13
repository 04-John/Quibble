import { ApiError, AuditJob, AuditResponse, AuditStartResponse } from "@/types/api";

/**
 * What the wallet page shows (DESIGN.md screen map, 04 and its exits): the audit in progress, the
 * finished report (05), no swaps (16), data unavailable (17) or too many requests (18).
 */
export type AuditView =
  | { kind: "starting" }
  | { kind: "progress"; job: AuditJob }
  | { kind: "report"; audit: AuditResponse }
  | { kind: "empty"; audit: AuditResponse }
  | { kind: "limited"; retryAfter: number }
  | { kind: "unavailable"; cause: UnavailableCause };

/**
 * Why screen 17 shows (owner, 13 Dec 2026, through lane A): the data provider failed (a job failed with
 * `upstream_unavailable`, set only on a CoinGecko error), our own request failed (anything else), or the
 * start route refused with its own message (503 in saved-only mode: "New audits are paused …").
 */
export type UnavailableCause = { kind: "provider" } | { kind: "ours" } | { kind: "message"; message: string };
export const OURS: UnavailableCause = { kind: "ours" };
const ours = (): AuditView => ({ kind: "unavailable", cause: OURS });

/** Fallback wait when a 429 carries no `retryAfter` (SPEC 11: three new audits a minute). */
export const DEFAULT_RETRY_AFTER = 60;

function finished(audit: AuditResponse): AuditView {
  return audit.legs.length === 0 ? { kind: "empty", audit } : { kind: "report", audit };
}

/**
 * The view for `GET /api/audit?address=…`'s answer (docs/LANES.md, 9 and 10 Dec): a saved audit at
 * once, or a job to poll; 429 is screen 18, any other failure screen 17 (our own request failed, or the
 * route's 503 message in saved-only mode). Returns the job id to poll.
 */
export function viewFromStart(status: number, body: unknown): { view: AuditView; jobId: string | null } {
  if (status === 200 || status === 202) {
    const start = AuditStartResponse.safeParse(body);
    if (start.success) {
      if (start.data.kind === "saved") return { view: finished(start.data.audit), jobId: null };
      return { view: { kind: "starting" }, jobId: start.data.jobId };
    }
  }
  const error = ApiError.safeParse(body);
  if (status === 429 || (error.success && error.data.error === "rate_limited")) {
    return { view: { kind: "limited", retryAfter: (error.success && error.data.retryAfter) || DEFAULT_RETRY_AFTER }, jobId: null };
  }
  if (status === 503 && error.success && error.data.error === "upstream_unavailable") {
    return { view: { kind: "unavailable", cause: { kind: "message", message: error.data.message } }, jobId: null };
  }
  return { view: ours(), jobId: null };
}

/** The view for one poll of `GET /api/audit/jobs/{jobId}`. A body that fails the contract is screen 17. */
export function viewFromJob(body: unknown): AuditView {
  const parsed = AuditJob.safeParse(body);
  if (!parsed.success) return ours();
  const job = parsed.data;
  if (job.status === "running") return { kind: "progress", job };
  if (job.status === "done" && job.audit) return finished(job.audit);
  if (job.error?.error === "rate_limited") return { kind: "limited", retryAfter: DEFAULT_RETRY_AFTER };
  if (job.status === "failed" && job.error?.error === "upstream_unavailable") return { kind: "unavailable", cause: { kind: "provider" } };
  return ours();
}

/** True when the view is final: polling stops. */
export function isSettled(view: AuditView): boolean {
  return view.kind !== "starting" && view.kind !== "progress";
}
