import Link from "next/link";
import { Suspense } from "react";
import { PRODUCT_NAME } from "@/lib/brand";
import { LogoBars } from "./LogoBars";

type Size = "sm" | "md" | "lg" | "xl";

/**
 * The quibble logo: the wordmark from design/logo (as the `.qb` mask in the stylesheet) and the two
 * bars as separate elements so they can move. Never set the name in a font in place of this.
 * Hover trades the bars' places; a route change replays their settle. On the hero card and in the
 * dark theme the green bar turns `on-hero-green` (stylesheet).
 */
export function Logo({ size = "md", href = "/", className = "" }: { size?: Size; href?: string | null; className?: string }) {
  const mark = (
    <b className={`qb ${size === "md" ? "" : size}`} role="img" aria-label={PRODUCT_NAME}>
      <Suspense fallback={<i />}>
        <LogoBars />
      </Suspense>
    </b>
  );
  if (href === null) return <span className={`logo ${className}`}>{mark}</span>;
  return (
    <Link className={`logo ${className}`} href={href} aria-label={`${PRODUCT_NAME} home`}>
      {mark}
    </Link>
  );
}
