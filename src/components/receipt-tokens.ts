/**
 * The DESIGN.md colour tokens the receipt uses ("Get your receipt", owner, 14 Dec 2026). The receipt is drawn
 * both in the page and by Next's ImageResponse, which cannot read CSS variables, so the values are repeated
 * here; tests/ui/receipt.test.ts checks each one against `src/app/globals.css` (light theme: paper is paper
 * in both themes).
 */
export const RECEIPT_TOKENS = {
  "--color-paper": "#f8f5ec",
  "--color-ink": "#0c110e",
  "--color-muted": "#5f6673",
  "--color-highlight": "#ffcd36",
  "--color-primary-ink": "#0e7f3f",
  "--color-hero": "#0c110e",
  "--color-on-hero": "#ffffff",
  "--color-on-hero-muted": "#a3aba6",
  "--color-on-hero-green": "#4ade80",
} as const;

/** The ink at low strength, for the paper's grain and the dashed rules. */
export const RECEIPT_INK_FAINT = { grain: "rgba(12, 17, 14, 0.06)", grain2: "rgba(12, 17, 14, 0.035)", rule: "rgba(12, 17, 14, 0.45)" } as const;

/** The image (and the receipt's own drawing size): 1080 by 1350, portrait. */
export const RECEIPT_SIZE = { width: 1080, height: 1350 } as const;
/** The paper inside the image, torn edges included. */
export const RECEIPT_PAPER = { width: 840, height: 1290, tooth: 24, edge: 14 } as const;
/** The link preview (og:image of /r/ while the flag is on): 1200 by 630, the size X and others show in full. */
export const RECEIPT_PREVIEW_SIZE = { width: 1200, height: 630 } as const;
