// GET /api/index (SPEC 7.4, 4.9): median unexplained cost and trade count per group and UTC day, from the
// daily index job, with the date range covered. `group`: all, dex, tier or size (default: every group);
// `days`: 1 to 30 (default 7). Cached 5 minutes (SPEC 7.7).
import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { readIndex } from "@/data/index-read";
import { IndexGroupType, IndexResponse, type ApiError } from "@/types/api";

const Query = z.object({
  group: IndexGroupType.optional(),
  days: z.coerce.number().int().min(1).max(30).default(7),
});

const error = (status: number, body: ApiError) => NextResponse.json(body, { status });

export async function GET(request: Request) {
  await connection();
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const q = Query.safeParse(params);
  if (!q.success) return error(400, { error: "invalid_input", message: "group must be all, dex, tier or size, and days a whole number from 1 to 30." });
  try {
    const body = IndexResponse.parse(await readIndex({ days: q.data.days, group: q.data.group ?? null, now: Math.floor(Date.now() / 1000) }));
    return NextResponse.json(body, { headers: { "cache-control": "public, s-maxage=300, stale-while-revalidate=600" } });
  } catch (e) {
    console.error("GET /api/index failed:", e instanceof Error ? e.message.slice(0, 300) : e);
    return error(500, { error: "internal", message: "The index could not be read." });
  }
}
