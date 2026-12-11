import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AuditResponse } from "@/types/api";
import { HANDCHECK_AUDIT_FILE, buildHandcheckAudit } from "./handcheck-audit";

// The layout fixture is engine output, never typed by hand (hard rule 2): the saved file must equal a
// fresh run of the engine over the hand-checked legs, and pass the contract.
describe("hand-checked layout audit", () => {
  it("matches a fresh engine run and passes the contract", () => {
    const saved = JSON.parse(readFileSync(HANDCHECK_AUDIT_FILE, "utf8"));
    expect(AuditResponse.safeParse(saved).success).toBe(true);
    expect(saved).toEqual(JSON.parse(JSON.stringify(buildHandcheckAudit())));
    // A full engine run: 1 s alone, over 3 minutes when the machine is shared with other heavy jobs
    // (load average 46 on 11 Dec). The check is the output, not the time, so the limit is generous.
  }, 600_000);

});
