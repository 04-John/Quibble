/**
 * The two-bar loader (`.swapl`): the logo bars alone, trading places, beside a short label such as
 * "Loading the report" (DESIGN.md, Skeletons). Never shown alone in place of a page.
 */
export function SwapLoader({ label, large = false }: { label?: string; large?: boolean }) {
  return (
    <span className="row g3 sm ink2" role="status" aria-live="polite">
      <span className={`swapl ${large ? "h-[30px] w-[54px]" : ""}`} aria-hidden="true" />
      {label ? <span>{label}</span> : <span className="sr-only">Loading</span>}
    </span>
  );
}
