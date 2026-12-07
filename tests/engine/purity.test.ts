// CLAUDE.md rule 4: nothing under src/engine imports a network client, a
// database client or the clock. The engine may import only decimal.js and
// its own modules.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = "src/engine";
const files = readdirSync(DIR).filter((f) => f.endsWith(".ts"));

describe("engine purity", () => {
  it.each(files)("%s imports only decimal.js and engine modules, and never reads the clock or the network", (f) => {
    const src = readFileSync(join(DIR, f), "utf8");
    const imports = [...src.matchAll(/from\s+["']([^"']+)["']|require\(\s*["']([^"']+)["']\s*\)|import\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
    for (const m of imports) expect(m === "decimal.js" || m.startsWith("./"), `${f} imports ${m}`).toBe(true);
    expect(src).not.toMatch(/Date\.now|new Date\(|performance\.now|fetch\(|process\.env|XMLHttpRequest|WebSocket/);
  });
});
