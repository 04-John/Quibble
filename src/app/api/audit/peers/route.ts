// GET /api/audit/peers?address=…&createdAt=…&tx=…&order=… (owner, 11 Dec 2026): screen 06's peer table
// for one leg of a saved audit, read when the swap's evidence opens: the peers its peer verdict used
// (SPEC 4.5). Read only, never part of a progress poll. 404 when the leg has no peer verdict.
import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { SOLANA_ADDRESS } from "@/data/audit-plan";
import { readPeerTable } from "@/data/peers-read";
import type { ApiError } from "@/types/api";

const Query = z.object({
  address: z.string().regex(SOLANA_ADDRESS),
  createdAt: z.coerce.number().int().positive(),
  tx: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{60,100}$/),
  order: z.coerce.number().int().min(0),
});

const error = (status: number, body: ApiError) => NextResponse.json(body, { status });

export async function GET(request: Request) {
  await connection();
  const q = Query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return error(400, { error: "invalid_input", message: "address, createdAt, tx and order are needed: a wallet, the audit's time, the transaction and the leg's position." });
  try {
    const table = await readPeerTable({ wallet: q.data.address, createdAt: q.data.createdAt, txHash: q.data.tx, order: q.data.order });
    if (!table) return error(404, { error: "not_found", message: "No peer table for this swap: it has no peer verdict." });
    // A saved audit never changes, so its tables can be cached for a long time.
    return NextResponse.json(table, { headers: { "cache-control": "public, s-maxage=86400, immutable" } });
  } catch (e) {
    console.error("GET /api/audit/peers failed:", e instanceof Error ? e.message.slice(0, 300) : e);
    return error(500, { error: "internal", message: "The peer table could not be read." });
  }
}
