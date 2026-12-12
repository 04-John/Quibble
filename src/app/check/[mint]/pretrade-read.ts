import { GET as pretradeRoute } from "@/app/api/pretrade/route";
import { PretradeResponse } from "@/types/api";

export type PretradeRead = { kind: "ok"; data: PretradeResponse } | { kind: "not_found" } | { kind: "error" };

/**
 * One pre-trade check through `GET /api/pretrade` called in-process (no network request and no URL built
 * from the request's host): the response, "not tracked" on the route's 404, or an error.
 */
export async function readPretradePage(mint: string, sizeUsd: number, side: PretradeResponse["side"]): Promise<PretradeRead> {
  try {
    const url = new URL("http://internal/api/pretrade");
    url.searchParams.set("mint", mint);
    url.searchParams.set("sizeUsd", String(sizeUsd));
    url.searchParams.set("side", side);
    const res = await pretradeRoute(new Request(url));
    if (res.status === 404) return { kind: "not_found" };
    const parsed = PretradeResponse.safeParse(res.ok ? await res.json() : null);
    return parsed.success ? { kind: "ok", data: parsed.data } : { kind: "error" };
  } catch {
    return { kind: "error" };
  }
}
