import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// DESIGN.md, Skeletons: each data route shows its own skeleton at once, through Next.js loading.tsx.
const ROUTES: [string, string][] = [
  ["src/app/wallet/[address]/loading.tsx", "ReportSkeleton"],
  ["src/app/wallet/[address]/swap/[signature]/loading.tsx", "SwapSkeleton"],
  ["src/app/costs/loading.tsx", "IndexSkeleton"],
  ["src/app/check/[mint]/loading.tsx", "CheckSkeleton"],
];

describe("page skeletons", () => {
  it.each(ROUTES)("%s shows %s", (file, skeleton) => {
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, "utf8")).toContain(`<${skeleton} />`);
  });
});
