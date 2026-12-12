import { cache } from "react";
import { latestSavedAudit } from "@/app/r/[address]/saved-audit";
import { readIndexPage } from "@/app/costs/index-read";
import { SAMPLE_WALLETS } from "@/config/samples";
import type { AuditResponse } from "@/types/api";
import type { LoadedSample } from "./SampleCards";

/** A sample's latest saved audit, read once per request (the hero card and the sample cards share it); null when it cannot be read. */
export const readSampleAudit = cache(async (address: string): Promise<AuditResponse | null> => {
  const audit = await latestSavedAudit(address);
  return audit && audit !== "error" ? audit : null;
});

/** The sample wallets whose saved audit could be read, in lane A's order. */
export async function readSamples(): Promise<LoadedSample[]> {
  const loaded = await Promise.all(SAMPLE_WALLETS.map(async (sample) => ({ sample, audit: await readSampleAudit(sample.address) })));
  return loaded.filter((s): s is LoadedSample => s.audit !== null);
}

/** The index for 01's band, read once per request. */
export const readHomeIndex = cache(readIndexPage);
