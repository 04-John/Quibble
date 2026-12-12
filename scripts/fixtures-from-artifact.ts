// Turns the `fixtures` workflow's artifact (name.body.json + name.meta.json) into tests/fixtures/api/name.json.
// Usage: tsx scripts/fixtures-from-artifact.ts <artifact dir>
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("usage: fixtures-from-artifact.ts <dir>");
for (const f of readdirSync(dir).filter((x) => x.endsWith(".meta.json"))) {
  const name = f.slice(0, -".meta.json".length);
  const meta = JSON.parse(readFileSync(join(dir, f), "utf8")) as { request: string; status: number; savedAt: string };
  const body = JSON.parse(readFileSync(join(dir, `${name}.body.json`), "utf8")) as unknown;
  writeFileSync(join("tests/fixtures/api", `${name}.json`), JSON.stringify({ _meta: { ...meta, note: "Saved from the deployed site by .github/workflows/fixtures.yml." }, body }, null, 2) + "\n");
  console.log(name, meta.status);
}
