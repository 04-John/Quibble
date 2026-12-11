import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SHARE_IMAGE_SIZE, SHARE_IMAGE_TOKENS } from "@/components/share-image-tokens";

describe("share image (08, owner 10 Dec 2026)", () => {
  const css = readFileSync("src/app/globals.css", "utf8");

  it("uses the design tokens' own values", () => {
    for (const [name, value] of Object.entries(SHARE_IMAGE_TOKENS)) {
      const first = css.match(new RegExp(`${name}:\\s*([^;]+);`));
      expect(first?.[1].trim().toLowerCase(), name).toBe(value);
    }
  });

  it("is 1200 by 630", () => {
    expect(SHARE_IMAGE_SIZE).toEqual({ width: 1200, height: 630 });
  });

  it("ships its fonts as TrueType, which the image renderer can read", () => {
    for (const f of ["BricolageGrotesque-ExtraBold", "GoogleSansFlex-Medium", "GoogleSansFlex-Bold"]) {
      expect(readFileSync(`public/fonts/${f}.ttf`).readUInt32BE(0), f).toBe(0x00010000);
    }
  });
});
