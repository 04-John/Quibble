import { GET as pretradeRoute } from "@/app/api/pretrade/route";
import { ApiError, PretradeResponse } from "@/types/api";

/**
 * "not_found": the route's 404 (not tracked, or with any-token pre-trade on, no pool on Solana); "busy": 429
 * (too many new token checks) or 503 (today's allowance used up), only with any-token pre-trade on. `message`
 * is the route's own sentence for these.
 */
export type PretradeRead =
  | { kind: "ok"; data: PretradeResponse }
  | { kind: "not_found"; message: string | null }
  | { kind: "busy"; message: string | null }
  | { kind: "error" };

const messageOf = async (res: Response): Promise<string | null> => {
  const parsed = ApiError.safeParse(await res.json().catch(() => null));
  return parsed.success ? parsed.data.message : null;
};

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
    if (res.status === 404) return { kind: "not_found", message: await messageOf(res) };
    if (res.status === 429 || res.status === 503) return { kind: "busy", message: await messageOf(res) };
    const parsed = PretradeResponse.safeParse(res.ok ? await res.json() : null);
    return parsed.success ? { kind: "ok", data: parsed.data } : { kind: "error" };
  } catch {
    return { kind: "error" };
  }
}
