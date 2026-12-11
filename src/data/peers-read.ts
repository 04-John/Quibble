// Reading screen 06's peer table (owner, 11 Dec 2026) for GET /api/audit/peers.
import { and, eq } from "drizzle-orm";
import { AuditPeersResponse } from "../types/api";
import { db, schema, withDbTimeout } from "./db";

/** One leg's peer table from a saved audit, or null when there is none (no verdict, or no such leg). */
export async function readPeerTable(a: { wallet: string; createdAt: number; txHash: string; order: number }): Promise<AuditPeersResponse | null> {
  const ap = schema.auditPeers;
  const [row] = await withDbTimeout("peer table", () =>
    db().select({ data: ap.data }).from(ap).where(and(eq(ap.wallet, a.wallet), eq(ap.createdAt, a.createdAt), eq(ap.txHash, a.txHash), eq(ap.legOrder, a.order))).limit(1),
  );
  return row ? AuditPeersResponse.parse(row.data) : null;
}
