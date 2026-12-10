// GET /api/audit/jobs/{id} (owner, 9 Dec 2026): a background audit's progress for screen 04's
// live count, and the report once it is done. A poll that finds the job stalled with work left
// starts its next run after answering (continuation jobs, owner, 10 Dec 2026), so a lost
// hand-over never leaves an audit stuck.
import { after, connection, NextResponse } from "next/server";
import { getJob, runJob } from "@/data/jobs";
import type { ApiError } from "@/types/api";

/** The run a poll may start goes on after the response, inside this function's limit. */
export const maxDuration = 300;

const error = (status: number, body: ApiError) => NextResponse.json(body, { status });

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return error(404, { error: "not_found", message: "No such audit." });
  try {
    const found = await getJob(id, Math.floor(Date.now() / 1000));
    if (!found) return error(404, { error: "not_found", message: "No such audit." });
    if (found.resume) after(() => runJob(id, new URL(request.url).origin));
    return NextResponse.json(found.job, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("GET /api/audit/jobs failed:", e instanceof Error ? e.message.slice(0, 300) : e);
    return error(500, { error: "internal", message: "The audit's progress could not be read." });
  }
}
