// GET /api/audit?address=… (SPEC 6, 7.7; owner, 9 Dec 2026): a saved audit newer than 10 minutes
// (any age for the three sample wallets, src/config/samples.ts) at once, or the id of a background job auditing the wallet. SPEC 11: a connection may start a few
// new audits a minute (429 after), and past the day's call threshold only saved audits are served. The audit runs after this response
// (`after`), within the function's time limit; no request waits for it.
import { after, connection, NextResponse } from "next/server";
import { SOLANA_ADDRESS } from "@/data/audit-plan";
import { isSampleWallet } from "@/config/samples";
import { savedAudit } from "@/data/audit";
import { isEarlierMethod } from "@/engine/method-version";
import { runJob, savedOnlyMode, startOrJoin } from "@/data/jobs";
import { clientKey } from "@/lib/client-key";
import { AuditStartResponse, type ApiError } from "@/types/api";

/** The job runs inside this function after the response: the whole audit must fit (Vercel Hobby allows 300 s). */
export const maxDuration = 300;

const error = (status: number, body: ApiError, headers?: HeadersInit) => NextResponse.json(body, { status, headers });

export async function GET(request: Request) {
  await connection(); // always live, never prerendered
  const address = new URL(request.url).searchParams.get("address")?.trim() ?? "";
  if (!SOLANA_ADDRESS.test(address)) return error(400, { error: "invalid_input", message: "That is not a Solana wallet address." });
  try {
    const now = Math.floor(Date.now() / 1000);
    // A sample wallet always opens its latest saved audit, whatever its age (owner, 12 Dec 2026); its audit
    // is re-run by hand (the benchmark workflow) when the method version changes.
    const sample = isSampleWallet(address);
    const saved = await savedAudit(address, now, sample ? null : undefined);
    // A saved audit made with an earlier method is re-run when a new audit may start (owner, 12 Dec 2026),
    // and otherwise served as it is: the page says "Made with an earlier version of the method".
    if (saved && (sample || !isEarlierMethod(saved))) return NextResponse.json(AuditStartResponse.parse({ kind: "saved", audit: saved }));
    // SPEC 11: past the day's call threshold no audit starts; the wallet's last saved audit is served with a notice.
    if (await savedOnlyMode(now)) {
      const last = await savedAudit(address, now, null);
      if (last) return NextResponse.json(AuditStartResponse.parse({ kind: "saved", audit: { ...last, notices: { ...last.notices, savedOnly: true } } }));
      return error(503, { error: "upstream_unavailable", message: "New audits are paused until midnight UTC to stay within the data allowance. Reports saved earlier still open." });
    }
    const started = await startOrJoin(address, now, clientKey(request.headers));
    if ("retryAfter" in started) {
      if (saved) return NextResponse.json(AuditStartResponse.parse({ kind: "saved", audit: saved }));
      return error(429, { error: "rate_limited", message: "Too many new audits from this connection. Try again in a minute.", retryAfter: started.retryAfter }, { "retry-after": String(started.retryAfter) });
    }
    const { jobId, created } = started;
    // The first run; later runs, if the audit needs them, are started from the job itself (continuation).
    if (created) after(() => runJob(jobId, new URL(request.url).origin));
    return NextResponse.json(AuditStartResponse.parse({ kind: "job", jobId }), { status: 202 });
  } catch (e) {
    console.error("GET /api/audit failed:", e instanceof Error ? e.message.slice(0, 300) : e);
    return error(500, { error: "internal", message: "The audit could not be started. Try again." });
  }
}
