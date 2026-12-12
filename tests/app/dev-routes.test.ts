import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import DevLayout from "@/app/dev/layout";

// Owner, 12 Dec 2026, late night: every /dev route returns notFound() in production.
const pages = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? pages(p) : f === "page.tsx" ? [p] : [];
  });

describe("/dev routes in production", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("the /dev layout calls notFound() in production, for every page under it", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => DevLayout({ children: null })).toThrow(/NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/);
  });

  it("renders its pages outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(DevLayout({ children: "page" })).toBe("page");
  });

  it("every /dev page also checks for production on its own", () => {
    const all = pages("src/app/dev");
    expect(all.length).toBeGreaterThan(0);
    for (const p of all) expect(readFileSync(p, "utf8"), p).toMatch(/process\.env\.NODE_ENV === "production"\) notFound\(\)/);
  });
});
