import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MCP_CLAUDE_CODE, MCP_TOOLS, MCP_URL, REPO_URL, docsLimits } from "@/components/docs-data";

// /docs (owner, 14 Dec 2026): one static page, wording from the README, every link to a route that exists.
vi.mock("@/components/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => children }));
const { default: DocsPage, metadata } = await import("@/app/docs/page");
const html = renderToStaticMarkup(createElement(DocsPage)).replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const readme = readFileSync("README.md", "utf8");
/** The README without its file references ("(SPEC 4.2)", "(VALIDATION 3)") and markdown emphasis. */
const plainReadme = readme.replace(/\s*\((SPEC|VALIDATION)[^)]*\)/g, "").replace(/\*\*/g, "").replace(/`/g, "");

/** Whether a site path is served by a page or route under src/app (static or dynamic segments). */
function routeExists(path: string): boolean {
  const segs = path.split(/[?#]/)[0].split("/").filter(Boolean);
  const walk = (dir: string, i: number): boolean => {
    const entries = readdirSync(dir).filter((e) => statSync(join(dir, e)).isDirectory());
    // Route groups add no segment.
    for (const g of entries.filter((e) => /^\(.+\)$/.test(e))) if (walk(join(dir, g), i)) return true;
    if (i === segs.length) return ["page.tsx", "page.ts", "route.ts", "route.tsx"].some((f) => existsSync(join(dir, f)));
    const exact = entries.find((e) => e === segs[i]);
    if (exact && walk(join(dir, exact), i + 1)) return true;
    return entries.filter((e) => /^\[[^.].*\]$/.test(e)).some((d) => walk(join(dir, d), i + 1));
  };
  return walk("src/app", 0);
}

describe("/docs", () => {
  it("renders its four sections, with page metadata", () => {
    for (const h of ["What quibble does", "Use quibble from AI agents (MCP)", "Data and limits", "Links"]) expect(html).toContain(`>${h}</h2>`);
    expect(metadata.title).toBe("Docs");
    expect(String(metadata.description)).toMatch(/MCP/);
    expect(html).toContain('<h1 class="title');
  });

  it("MCP: the server URL, the Claude Code command exactly as in the README, and the three tools", () => {
    expect(text).toContain(MCP_URL);
    expect(text).toContain("Streamable HTTP, no key, read-only");
    expect(readme).toContain(`**\`${MCP_URL}\`**`);
    const readmeCommand = readme.match(/```bash\n(claude mcp add [^\n]+)\n```/)?.[1];
    expect(readmeCommand).toBe(MCP_CLAUDE_CODE);
    expect(html).toContain(`>${MCP_CLAUDE_CODE}</pre>`);
    expect(MCP_TOOLS.map((t) => t.name)).toEqual(["check_trade_cost", "get_wallet_report", "get_cost_index"]);
    for (const t of MCP_TOOLS) {
      expect(html).toContain(`data-tool="${t.name}"`);
      // Arguments and description as the README's table has them: no parameter is invented.
      const row = plainReadme.split("\n").find((l) => l.startsWith(`| ${t.name} |`))!;
      const [, , args, what] = row.split("|").map((c) => c.trim());
      expect(t.args).toBe(args);
      expect(what.startsWith(t.what.replace(/\.$/, ""))).toBe(true);
      expect(text).toContain(t.example);
    }
  });

  it("Data and limits: the sources, read-only, and the README's limits with the same figures", () => {
    expect(text).toContain("On-chain data provided by GeckoTerminal . Powered by CoinGecko API .");
    expect(text).toContain("nothing is signed and no wallet connection is needed");
    for (const l of docsLimits()) {
      expect(plainReadme).toContain(l.lead);
      expect(plainReadme).toContain(`Why: ${l.why}`);
      expect(text).toContain(l.lead);
    }
    expect(text).toContain("Estimates from public on-chain trades. Not financial advice.");
  });

  it("every link resolves: internal ones to a route under src/app, external ones to the README's own sites", () => {
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs.length).toBeGreaterThanOrEqual(7);
    for (const h of ["/method", "/method/validation", "/costs", REPO_URL]) expect(hrefs).toContain(h);
    expect(hrefs.some((h) => h.startsWith("/wallet/"))).toBe(true);
    for (const h of hrefs) {
      if (h.startsWith("/")) expect(routeExists(h), h).toBe(true);
      else {
        expect(h, h).toMatch(/^https:\/\//);
        expect(readme.includes(h) || readme.includes(`${h}.git`), h).toBe(true);
      }
    }
    // The resolver itself: a route that exists, a dynamic one, and one that does not.
    expect(routeExists("/api/mcp")).toBe(true);
    expect(routeExists("/r/abc/receipt.png")).toBe(true);
    expect(routeExists("/nowhere")).toBe(false);
  });

  it("is in the main menu, the tab bar and the footer", async () => {
    const { NAV_ITEMS, activeNav } = await import("@/components/nav-items");
    expect(NAV_ITEMS.at(-1)).toMatchObject({ href: "/docs", label: "Docs", short: "Docs" });
    expect(activeNav("/docs")).toBe("/docs");
    const { Footer } = await import("@/components/Footer");
    expect(renderToStaticMarkup(createElement(Footer))).toContain('href="/docs">Docs</a>');
    expect(routeExists("/docs")).toBe(true);
  });
});
