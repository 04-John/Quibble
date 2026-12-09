// GET /api/collect (SPEC 7.3, 7.4): one collector pass, called by the scheduler
// with the secret header. Works for at most 50 seconds, oldest-fetched first.
import { timingSafeEqual } from "node:crypto";
import { coingeckoForCollector } from "@/data/coingecko";
import { scheduledPass } from "@/data/scheduled";

export const maxDuration = 60;

function authorised(header: string | null): boolean {
  const secret = process.env.COLLECT_SECRET;
  if (!secret || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  if (!authorised(req.headers.get("x-collect-secret"))) {
    return Response.json({ error: "unauthorised", message: "Missing or wrong collector secret." }, { status: 401 });
  }
  try {
    const r = await scheduledPass({ client: coingeckoForCollector(), trigger: "api", budgetMs: 50_000, concurrency: 4 });
    return Response.json({
      runId: r.runId,
      inserted: r.inserted,
      poolsDue: r.poolsDue,
      poolsRun: r.poolsRun,
      poolsRefreshed: r.poolsRefreshed,
      calls: r.calls + r.refreshCalls,
      errors: r.errors.length,
      seconds: r.seconds,
    });
  } catch {
    return Response.json({ error: "collector_failed", message: "The collector pass failed; see the server log." }, { status: 500 });
  }
}
