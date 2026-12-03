import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Guards the saved CoinGecko responses (SPEC 10.4): each one is a real,
// successful response, and none carries anything that looks like a key.
const dir = join(__dirname, "fixtures", "coingecko");
const files = readdirSync(dir).filter((f) => f.endsWith(".json"));

describe("coingecko fixtures", () => {
  it("exist", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)("%s was saved from a 200 response with no key in it", (f) => {
    const text = readFileSync(join(dir, f), "utf8");
    const doc = JSON.parse(text) as { _meta: { status: number; request: string } };
    expect(doc._meta.status).toBe(200);
    expect(text).not.toMatch(/x[-_]cg[-_](pro|demo)[-_]api[-_]key/i);
    expect(text).not.toMatch(/CG-[A-Za-z0-9]{20,}/);
  });
});
