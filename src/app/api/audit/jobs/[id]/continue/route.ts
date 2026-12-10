// POST /api/audit/jobs/{id}/continue (continuation jobs, owner, 10 Dec 2026): the next run of an
// audit, asked for by the run before it. Server to server only, with the server secret; it answers
// at once and runs after the response. If this request is lost, the next progress poll starts the run.
import { timingSafeEqual } from "node:crypto";
import { after, NextResponse } from "next/server";
import { runJob } from "@/data/jobs";

export const maxDuration = 300;

function authorised(header: string | null): boolean {
  const secret = process.env.COLLECT_SECRET;
  if (!secret || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!authorised(request.headers.get("x-continue-secret"))) return NextResponse.json({ error: "unauthorised", message: "Missing or wrong secret." }, { status: 401 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "not_found", message: "No such audit." }, { status: 404 });
  // runJob claims the job atomically: a duplicate request, or a poll starting the same run, does nothing.
  after(() => runJob(id, new URL(request.url).origin));
  return NextResponse.json({ accepted: true }, { status: 202 });
}
