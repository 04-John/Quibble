// Reading the daily execution index (SPEC 4.9, 7.2 index_daily) for GET /api/index.
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { db, schema, withDbTimeout } from "./db";
import type { IndexResponse } from "../types/api";

/** The index rows of the `days` UTC days up to yesterday (the job writes a day after it ends), for one group type or all. */
export async function readIndex(a: { days: number; group: "all" | "dex" | "tier" | "size" | null; now: number }): Promise<IndexResponse> {
  const day = 86_400;
  const today = Math.floor(a.now / day) * day;
  const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
  const range = { from: iso(today - a.days * day), to: iso(today - day) };
  const d = schema.indexDaily;
  const where = and(gte(d.date, range.from), lte(d.date, range.to), a.group ? eq(d.groupType, a.group) : undefined);
  const rows = await withDbTimeout("read index", () => db().select().from(d).where(where).orderBy(asc(d.date), asc(d.groupType), asc(d.groupValue)));
  return {
    range,
    rows: rows.map((r) => ({ date: r.date, groupType: r.groupType as "all" | "dex" | "tier" | "size", groupValue: r.groupValue, medianUnexplainedPct: r.medianUnexplainedPct === null ? null : Number(r.medianUnexplainedPct), tradeCount: r.tradeCount })),
  };
}
