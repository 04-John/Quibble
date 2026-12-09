import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The theme and global stylesheet are a port of design/ui.css with the DESIGN.md tokens
// (BUILD_CHECKLIST Phase 6). These checks keep the port complete and the tokens exact.

const root = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const globals = read("src/app/globals.css");
const uiCss = read("design/ui.css");
const design = read("DESIGN.md");

function themeBlock(): string {
  const start = globals.indexOf("@theme {");
  return globals.slice(start, globals.indexOf("\n}", start));
}

describe("theme tokens", () => {
  it("defines every DESIGN.md colour with the same value", () => {
    const front = design.split("---")[1];
    const colours = front.slice(front.indexOf("colors:"), front.indexOf("typography:"));
    const pairs = [...colours.matchAll(/^\s+([a-z-]+):\s+"(#[0-9A-Fa-f]{6})"/gm)];
    expect(pairs.length).toBeGreaterThan(15);
    const theme = themeBlock();
    for (const [, name, hex] of pairs) {
      const m = theme.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6});`));
      expect(m?.[1].toLowerCase(), name).toBe(hex.toLowerCase());
    }
  });

  it("keeps the ui.css motion values", () => {
    const theme = themeBlock();
    expect(theme).toContain("--ease-quibble: cubic-bezier(0.16, 1, 0.3, 1)");
    expect(theme).toContain("--duration-fast: 140ms");
    expect(theme).toContain("--duration-med: 280ms");
    expect(theme).toContain("--duration-slow: 520ms");
  });
});

describe("ui.css port", () => {
  // Rules that only draw the phone artboard, or that the app draws on its own element instead.
  const artboardOnly = new Set(["app", "phone", "screen", "island", "home-ind", "mscrim", "sheet", "mbody", "push"]);

  it("ports every class", () => {
    const classes = new Set([...uiCss.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1]));
    const missing = [...classes].filter((c) => !artboardOnly.has(c) && !new RegExp(`\\.${c}(?![\\w-])`).test(globals));
    expect(missing).toEqual([]);
  });

  it("ports every keyframe", () => {
    const frames = [...uiCss.matchAll(/@keyframes\s+(\w+)/g)].map((m) => m[1]);
    for (const f of frames) expect(globals, f).toContain(`@keyframes ${f}{`);
  });

  it("uses no ui.css variable names", () => {
    expect(globals).not.toMatch(/var\(--(bg[0-3]|ink[23]?|line2?|sig|sigink|sigwash|onsig|hi|hiwash|dark|scrim|sans|head|ease|fast|med|slow)\)/);
  });
});

describe("no inline hex colours in components", () => {
  function files(dir: string): string[] {
    if (!existsSync(dir)) return [];
    return readdirSync(dir).flatMap((name) => {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) return name === "api" ? [] : files(p);
      return /\.(tsx|ts)$/.test(name) ? [p] : [];
    });
  }

  it("finds none under src/components and src/app", () => {
    const offenders = [...files(join(root, "src/components")), ...files(join(root, "src/app"))].filter((p) =>
      /#[0-9a-fA-F]{3,8}\b/.test(readFileSync(p, "utf8").replace(/&#\d+;|href="#[\w-]*"|"#[\w-]+"/g, "")),
    );
    expect(offenders).toEqual([]);
  });
});
