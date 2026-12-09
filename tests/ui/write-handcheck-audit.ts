// Writes tests/fixtures/ui/handcheck-audit.json from the engine. Run: npx tsx tests/ui/write-handcheck-audit.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { HANDCHECK_AUDIT_FILE, buildHandcheckAudit } from "./handcheck-audit";

const audit = buildHandcheckAudit();
mkdirSync(dirname(HANDCHECK_AUDIT_FILE), { recursive: true });
writeFileSync(HANDCHECK_AUDIT_FILE, JSON.stringify(audit, null, 1) + "\n");
console.log(`${HANDCHECK_AUDIT_FILE}: ${audit.legs.length} legs, ${audit.swaps.length} swaps`);
