// GET /api/audit?address=… (SPEC 6, 7.7; owner, 9 Dec 2026): a saved audit newer than 10 minutes
// at once, or the id of a background job auditing the wallet. The audit runs after this response
// (`after`), within the function's time limit; no request waits for it.
import { after, connection, NextResponse } from "next/server";
import { SOLANA_ADDRESS } from "@/data/audit-plan";
import { savedAudit } from "@/data/audit";
import { runJob, startOrJoin } from "@/data/jobs";
import { AuditStartResponse, type ApiError } from "@/types/api";

/** The job runs inside this function after the response: the whole audit must fit (Vercel Hobby allows 300 s). */
export const maxDuration = 300;

const error = (status: number, body: ApiError) => NextResponse.json(body, { status });

export async function GET(request: Request) {
  await connection(); // always live, never prerendered
  const address = new URL(request.url).searchParams.get("address")?.trim() ?? "";
  if (!SOLANA_ADDRESS.test(address)) return error(400, { error: "invalid_input", message: "That is not a Solana wallet address." });
  try {
    const now = Math.floor(Date.now() / 1000);
    const saved = await savedAudit(address, now);
    if (saved) return NextResponse.json(AuditStartResponse.parse({ kind: "saved", audit: saved }));
    const { jobId, created } = await startOrJoin(address, now);
    if (created) after(() => runJob(jobId, address, now));
    return NextResponse.json(AuditStartResponse.parse({ kind: "job", jobId }), { status: 202 });
  } catch (e) {
    console.error("GET /api/audit failed:", e instanceof Error ? e.message.slice(0, 300) : e);
    return error(500, { error: "internal", message: "The audit could not be started. Try again." });
  }
}
