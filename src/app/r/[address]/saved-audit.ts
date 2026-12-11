import { GET as latestAudit } from "@/app/api/audit/latest/route";
import { AuditResponse } from "@/types/api";

/**
 * The wallet's latest saved audit, read through `GET /api/audit/latest` called in-process (no
 * network request, so no URL is ever built from the request's host): an audit, null when none is
 * saved, or "error". The wallet must already be checked with `isSolanaAddress`.
 */
export async function latestSavedAudit(wallet: string): Promise<AuditResponse | null | "error"> {
  try {
    const url = new URL("http://internal/api/audit/latest");
    url.searchParams.set("address", wallet);
    const res = await latestAudit(new Request(url));
    if (res.status === 404) return null;
    const parsed = AuditResponse.safeParse(res.ok ? await res.json() : null);
    return parsed.success ? parsed.data : "error";
  } catch {
    return "error";
  }
}
