import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AppShell } from "@/components/AppShell";
import { PageTransition } from "@/components/PageTransition";
import { PublicShell } from "@/components/PublicShell";

// The swap transition and reduced motion (DESIGN.md, Motion and The swap). Checked in a real browser on
// 12 Dec 2026; these tests keep the three causes of the failures found then from coming back.
const css = readFileSync("src/app/globals.css", "utf8");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

describe("the swap transition", () => {
  it("is the outermost element of both shells, above every DOM element", () => {
    // React runs a <ViewTransition>'s enter and exit only when no new DOM element sits above it.
    expect(AppShell({ children: null }).type).toBe(PageTransition);
    expect(PublicShell({ children: null }).type).toBe(PageTransition);
  });

  it("is not wrapped again inside a page, where it could never fire", () => {
    const own = [...files("src/app"), ...files("src/components")].filter((f) => !f.endsWith("PageTransition.tsx") && !/Shell\.tsx$/.test(f));
    expect(own.filter((f) => readFileSync(f, "utf8").includes("<PageTransition"))).toEqual([]);
  });

  it("never lets a page grow wider than a phone while sections slide in", () => {
    expect(css).toMatch(/\.page\{[^}]*overflow-x:clip/);
  });
});

describe("reduced motion", () => {
  const start = css.lastIndexOf("@media (prefers-reduced-motion:reduce){");
  const block = css.slice(start, css.indexOf("\n}", start));

  it("stops every looping animation instead of running it at 1ms", () => {
    const loops = [...css.matchAll(/([^{}]+)\{[^}]*animation:[^;}]*infinite/g)].map((m) => m[1].trim());
    expect(loops.length).toBeGreaterThan(0);
    const stopped = block.slice(0, block.indexOf("{animation:none!important}"));
    // A rule with !important on the base selector also stops its state variants (.qb.load, .swapbars.loading).
    const base = (sel: string) => sel.replace(/^.*\*\/\s*/, "").trim().replace(/\.(load|loading)\b/g, "");
    for (const sel of loops.flatMap((l) => l.split(","))) expect(stopped).toContain(base(sel));
  });

  it("turns the route change into a plain fade, with the menus still", () => {
    expect(block).toContain("::view-transition-group(*){animation:none!important}");
    expect(block).toMatch(/::view-transition-old\(\*\)\{animation:fade var\(--duration-fast\) linear reverse/);
    expect(block).toMatch(/::view-transition-new\(\*\)\{animation:fade var\(--duration-fast\)/);
    expect(block).toContain("::view-transition-new(site-nav),::view-transition-new(tab-bar){animation:none!important}");
  });

  it("sits inside the components layer, whose braces balance", () => {
    let depth = 0;
    for (const ch of css.replace(/\/\*[\s\S]*?\*\//g, "")) {
      if (ch === "{") depth++;
      if (ch === "}") depth--;
      expect(depth).toBeGreaterThanOrEqual(0);
    }
    expect(depth).toBe(0);
    expect(css.trimEnd().endsWith("}\n}")).toBe(true);
  });
});
