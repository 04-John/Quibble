// The three sample wallets (src/config/samples.ts) always open their saved report and never start an audit (owner,
// 13 Dec 2026, after the live sweep: /wallet/812AJc… showed the audit screen, then "not reachable", when the
// start request failed). Their latest saved audit, whatever its age or method version, read twice; when the
// database cannot be read, the same saved report as committed with the repo (tests/fixtures/ui/sample-*.json,
// saved from the deployed site on 12 Dec 2026), never a job. Server only.
import { SAMPLE_WALLETS, isSampleWallet } from "@/config/samples";
import { AuditResponse } from "@/types/api";
import sampleGood from "../../tests/fixtures/ui/sample-good.json";
import sampleAverage from "../../tests/fixtures/ui/sample-average.json";
import samplePoor from "../../tests/fixtures/ui/sample-poor.json";
import { savedAudit } from "./audit";

/** Each sample's saved report as committed, in SAMPLE_WALLETS order. */
const COMMITTED = [sampleGood, sampleAverage, samplePoor].map((f) => AuditResponse.parse({ ...f.body, fromSaved: true }));

/** The committed saved report of a sample wallet; null for any other wallet. */
export function committedSampleAudit(address: string): AuditResponse | null {
  const i = SAMPLE_WALLETS.findIndex((s) => s.address === address);
  return i < 0 ? null : (COMMITTED[i] ?? null);
}

/**
 * A sample wallet's report: its latest saved audit from the database (two tries), else the committed copy.
 * Null only for a wallet that is not a sample.
 */
export async function sampleAudit(address: string, now: number = Math.floor(Date.now() / 1000)): Promise<AuditResponse | null> {
  if (!isSampleWallet(address)) return null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const saved = await savedAudit(address, now, null);
      if (saved) return saved;
      break;
    } catch (e) {
      console.error("sample audit read failed:", e instanceof Error ? e.message.slice(0, 200) : e);
    }
  }
  return committedSampleAudit(address);
}
