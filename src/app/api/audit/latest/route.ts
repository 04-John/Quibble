// GET /api/audit/latest?address=… (owner, 10 Dec 2026): the wallet's latest saved audit, whatever its
// age, for the shared report card (/r/[address]). Read only: it never starts an audit and never
// counts against the per-IP allowance (SPEC 11). 404 when no audit of the wallet is saved.
import { connection, NextResponse } from "next/server";
import { SOLANA_ADDRESS } from "@/data/audit-plan";
import { isSampleWallet } from "@/config/samples";
import { savedAudit } from "@/data/audit";
import { sampleAudit } from "@/data/sample-audit";
import { AuditResponse, type ApiError } from "@/types/api";

const error = (status: number, body: ApiError) => NextResponse.json(body, { status });

export async function GET(request: Request) {
  await connection(); // always live, never prerendered
  const address = new URL(request.url).searchParams.get("address")?.trim() ?? "";
  if (!SOLANA_ADDRESS.test(address)) return error(400, { error: "invalid_input", message: "That is not a Solana wallet address." });
  try {
    const now = Math.floor(Date.now() / 1000);
    // A sample wallet's report always opens (owner, 13 Dec 2026): from the database, else its committed copy.
    const saved = isSampleWallet(address) ? await sampleAudit(address, now) : await savedAudit(address, now, null);
    if (!saved) return error(404, { error: "not_found", message: "No saved report for this wallet yet." });
    return NextResponse.json(AuditResponse.parse(saved), { headers: { "cache-control": "public, s-maxage=60, stale-while-revalidate=300" } });
  } catch (e) {
    console.error("GET /api/audit/latest failed:", e instanceof Error ? e.message.slice(0, 300) : e);
    return error(500, { error: "internal", message: "The saved report could not be read." });
  }
}
