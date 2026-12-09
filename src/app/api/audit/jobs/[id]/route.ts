// GET /api/audit/jobs/{id} (owner, 9 Dec 2026): a background audit's progress for screen 04's
// live count, and the report once it is done.
import { connection, NextResponse } from "next/server";
import { getJob } from "@/data/jobs";
import type { ApiError } from "@/types/api";

const error = (status: number, body: ApiError) => NextResponse.json(body, { status });

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return error(404, { error: "not_found", message: "No such audit." });
  try {
    const job = await getJob(id, Math.floor(Date.now() / 1000));
    if (!job) return error(404, { error: "not_found", message: "No such audit." });
    return NextResponse.json(job, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("GET /api/audit/jobs failed:", e instanceof Error ? e.message.slice(0, 300) : e);
    return error(500, { error: "internal", message: "The audit's progress could not be read." });
  }
}
