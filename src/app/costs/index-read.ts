import { GET as indexRoute } from "@/app/api/index/route";
import { IndexResponse } from "@/types/api";

/**
 * The index for the last 7 days through `GET /api/index` called in-process (no network request and
 * no URL built from the request's host), or null when it cannot be read.
 */
export async function readIndexPage(): Promise<IndexResponse | null> {
  try {
    const res = await indexRoute(new Request("http://internal/api/index?days=7"));
    const parsed = IndexResponse.safeParse(res.ok ? await res.json() : null);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
