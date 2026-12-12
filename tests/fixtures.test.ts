import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

// Guards the saved API responses (SPEC 10.4): each one is a real, successful
// response, and none carries anything that looks like a key.
const KEY_PATTERNS = [/x[-_]cg[-_](pro|demo)[-_]api[-_]key/i, /CG-[A-Za-z0-9]{20,}/, /api[-_]?key=/i];

function expectNoKey(text: string) {
  for (const p of KEY_PATTERNS) expect(text).not.toMatch(p);
}

const cgDir = join(__dirname, "fixtures", "coingecko");
const cgFiles = readdirSync(cgDir).filter((f) => f.endsWith(".json"));

describe("coingecko fixtures", () => {
  it("exist", () => {
    expect(cgFiles.length).toBeGreaterThan(0);
  });

  it.each(cgFiles)("%s was saved from a 200 response with no key in it", (f) => {
    const text = readFileSync(join(cgDir, f), "utf8");
    const doc = JSON.parse(text) as { _meta: { status: number; request: string } };
    expect(doc._meta.status).toBe(200);
    expectNoKey(text);
  });
});

// The hand-checked swaps (SPEC 10.1): raw data behind notebooks/handcheck.ipynb.
const hcDir = join(__dirname, "fixtures", "handcheck");
const rawDir = join(hcDir, "raw");
const rawFiles = readdirSync(rawDir);

describe("hand-check fixtures", () => {
  it.each(rawFiles)("raw/%s parses and has no key in it", (f) => {
    const buf = readFileSync(join(rawDir, f));
    const text = f.endsWith(".gz") ? gunzipSync(buf).toString("utf8") : buf.toString("utf8");
    const doc = JSON.parse(text) as { _meta: { requests: string[] } };
    expect(doc._meta.requests.length).toBeGreaterThan(0);
    expectNoKey(text);
  });

  it("lists 27 swaps (20, plus 3 Meteora and 2 Raydium AMM v4 added per SPEC 10.1, and 2 PumpSwap added 11 Dec 2026), at least three of them routed, and every file they name exists", () => {
    const spec = JSON.parse(readFileSync(join(hcDir, "swaps.json"), "utf8")) as {
      pools: Record<string, Record<string, string>>;
      swaps: { legs: unknown[]; candles?: string }[];
    };
    expect(spec.swaps).toHaveLength(27);
    expect(spec.swaps.filter((s) => s.legs.length > 1).length).toBeGreaterThanOrEqual(3);
    const named = [...Object.values(spec.pools).flatMap((p) => Object.values(p)), ...spec.swaps.flatMap((s) => (s.candles ? [s.candles] : []))];
    for (const f of named) expect(rawFiles).toContain(f);
  });

  it("has an expected value file written by the notebook", () => {
    const expected = JSON.parse(readFileSync(join(hcDir, "expected.json"), "utf8")) as { swaps: unknown[] };
    expect(expected.swaps).toHaveLength(27);
  });
});

// Real responses from the deployed site for the interface (docs/LANES.md, "Fixtures"), saved by
// scripts/save-api-fixtures.ts: each parses against the contract it was sent under.
const apiDir = join(__dirname, "fixtures", "api");
const apiFiles = readdirSync(apiDir).filter((f) => f.endsWith(".json"));

describe("api fixtures", () => {
  it("cover the start, the job's progress and the saved audit", () => {
    for (const prefix of ["audit-start-", "job-", "audit-saved-"]) expect(apiFiles.some((f) => f.startsWith(prefix))).toBe(true);
  });

  it.each(apiFiles)("%s parses against src/types/api.ts and has no key in it", async (f) => {
    const { ApiError, AuditJob, AuditPeersResponse, AuditStartResponse, IndexResponse, PretradeResponse } = await import("@/types/api");
    const text = readFileSync(join(apiDir, f), "utf8");
    const doc = JSON.parse(text) as { _meta: { status: number; request: string }; body: unknown };
    expectNoKey(text);
    // A saved error answer (a token quibble does not track) parses as the typed error.
    if (doc._meta.status >= 400) {
      ApiError.parse(doc.body);
      return;
    }
    expect([200, 202]).toContain(doc._meta.status);
    if (f.startsWith("job-")) AuditJob.parse(doc.body);
    else if (f.startsWith("pretrade-")) PretradeResponse.parse(doc.body);
    else if (f.startsWith("index-")) IndexResponse.parse(doc.body);
    else if (f.startsWith("peers-")) AuditPeersResponse.parse(doc.body);
    else AuditStartResponse.parse(doc.body);
  });
});
