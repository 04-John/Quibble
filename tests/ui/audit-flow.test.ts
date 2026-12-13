import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_RETRY_AFTER, isSettled, viewFromJob, viewFromStart } from "@/components/audit-flow";

const DIR = "tests/fixtures/api";
const load = (name: string) => JSON.parse(readFileSync(`${DIR}/${name}`, "utf8")) as { _meta: { status: number }; body: unknown };
const files = readdirSync(DIR);

describe("wallet page flow, against lane A's saved responses", () => {
  it.each(["judged", "routed", "notjudged", "somefailed", "empty"])("starts a job for %s", (label) => {
    const f = load(`audit-start-${label}.json`);
    const { view, jobId } = viewFromStart(f._meta.status, f.body);
    expect(view.kind).toBe("starting");
    expect(jobId).toMatch(/\w/);
  });

  it.each(["judged", "routed", "notjudged", "somefailed"])("opens the saved report for %s at once", (label) => {
    const f = load(`audit-saved-${label}.json`);
    const { view, jobId } = viewFromStart(f._meta.status, f.body);
    expect(view.kind).toBe("report");
    expect(jobId).toBeNull();
  });

  it("shows screen 16 for the wallet with no swaps, saved or finished", () => {
    const f = load("audit-saved-empty.json");
    expect(viewFromStart(f._meta.status, f.body).view.kind).toBe("empty");
    const done = files.find((n) => n.startsWith("job-empty-") && n.includes("-done-"))!;
    expect(viewFromJob(load(done).body).kind).toBe("empty");
  });

  it("shows progress for every running snapshot and the report for every finished one", () => {
    for (const name of files.filter((n) => n.startsWith("job-"))) {
      const view = viewFromJob(load(name).body);
      if (name.includes("-running-")) expect(view.kind, name).toBe("progress");
      else if (!name.startsWith("job-empty-")) expect(view.kind, name).toBe("report");
      expect(isSettled(view), name).toBe(!name.includes("-running-"));
    }
  });

  it("sends a rate-limited start to screen 18 with its wait", () => {
    const body = { error: "rate_limited", message: "Too many new audits", retryAfter: 42 };
    expect(viewFromStart(429, body).view).toEqual({ kind: "limited", retryAfter: 42 });
    expect(viewFromStart(429, { error: "rate_limited", message: "x" }).view).toEqual({ kind: "limited", retryAfter: DEFAULT_RETRY_AFTER });
  });

  it("sends an unreachable provider, an internal error or a broken body to screen 17", () => {
    expect(viewFromStart(503, { error: "upstream_unavailable", message: "x" }).view.kind).toBe("unavailable");
    expect(viewFromStart(500, { error: "internal", message: "x" }).view.kind).toBe("unavailable");
    expect(viewFromStart(200, { nonsense: true }).view.kind).toBe("unavailable");
    expect(viewFromJob({ nonsense: true }).kind).toBe("unavailable");
  });

  it("sends a failed job to 17, or to 18 when it was rate-limited", () => {
    const running = load(files.find((n) => n.startsWith("job-judged-") && n.includes("-running-"))!).body as Record<string, unknown>;
    const failed = (error: string) => ({ ...running, status: "failed", error: { error, message: "x" } });
    expect(viewFromJob(failed("upstream_unavailable")).kind).toBe("unavailable");
    expect(viewFromJob(failed("rate_limited")).kind).toBe("limited");
  });
});

describe("screen 17 says whose failure it was (owner, 13 Dec 2026, through lane A)", () => {
  const running = load(files.find((n) => n.startsWith("job-judged-") && n.includes("-running-"))!).body as Record<string, unknown>;
  const failed = (error: string) => ({ ...running, status: "failed", error: { error, message: "x" } });
  // The route's own words for saved-only mode (src/app/api/audit/route.ts).
  const PAUSED = "New audits are paused until midnight UTC to stay within the data allowance. Reports saved earlier still open.";

  it("the provider only when a job failed on a CoinGecko error; ours for every other failure; the paused route keeps its message", () => {
    expect(viewFromJob(failed("upstream_unavailable"))).toEqual({ kind: "unavailable", cause: { kind: "provider" } });
    expect(viewFromJob(failed("internal"))).toEqual({ kind: "unavailable", cause: { kind: "ours" } });
    expect(viewFromJob({ nonsense: true })).toEqual({ kind: "unavailable", cause: { kind: "ours" } });
    expect(viewFromStart(500, { error: "internal", message: "x" }).view).toEqual({ kind: "unavailable", cause: { kind: "ours" } });
    expect(viewFromStart(200, { nonsense: true }).view).toEqual({ kind: "unavailable", cause: { kind: "ours" } });
    expect(viewFromStart(502, "<html>Bad gateway</html>").view).toEqual({ kind: "unavailable", cause: { kind: "ours" } });
    expect(viewFromStart(503, { error: "upstream_unavailable", message: PAUSED }).view).toEqual({ kind: "unavailable", cause: { kind: "message", message: PAUSED } });
    expect(readFileSync("src/app/api/audit/route.ts", "utf8")).toContain(PAUSED);
  });
});
