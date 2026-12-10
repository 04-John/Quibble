import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AuditResponse } from "@/types/api";

// Development only. The layout audit made by the engine from the hand-checked legs
// (tests/ui/handcheck-audit.ts); its wallet is the label "handcheck", not an address.
export function handcheckAudit(): AuditResponse {
  const file = join(process.cwd(), "tests/fixtures/ui/handcheck-audit.json");
  return AuditResponse.parse(JSON.parse(readFileSync(file, "utf8")));
}
