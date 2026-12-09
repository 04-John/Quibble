/**
 * A skeleton shape: a pill (default), a rounded block or a circle in soft grey with the 1.4s shimmer;
 * on the hero card it uses the dark shimmer (stylesheet). Skeletons hold the exact layout of the page
 * that is coming, so nothing jumps when data arrives.
 */
export function Skel({ w, h = 11, shape = "pill", className = "" }: { w: number | string; h?: number; shape?: "pill" | "block" | "round"; className?: string }) {
  const cls = shape === "block" ? "b" : shape === "round" ? "o" : "";
  return <span className={`skel ${cls} ${className}`} style={{ width: w, height: h }} aria-hidden="true" />;
}
