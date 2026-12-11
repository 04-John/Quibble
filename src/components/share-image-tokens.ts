/**
 * The DESIGN.md colour tokens the share image uses. The image is drawn by Next's ImageResponse, which
 * cannot read CSS variables, so the values are repeated here; tests/ui/share-image.test.ts checks each
 * one against `src/app/globals.css`, the single source.
 */
export const SHARE_IMAGE_TOKENS = {
  "--color-hero": "#0c110e",
  "--color-on-hero": "#ffffff",
  "--color-on-hero-muted": "#a3aba6",
  "--color-on-hero-green": "#4ade80",
  "--color-highlight": "#ffcd36",
} as const;

export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 } as const;
