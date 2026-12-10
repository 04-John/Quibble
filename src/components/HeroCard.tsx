/**
 * The hero card: one per screen, near-black with white text, holding the figure the user came for
 * (DESIGN.md, Components). Muted label, the 40px figure, a cost bar, a row of chips, then quick actions.
 */
export function HeroCard({
  children,
  big = false,
  className = "",
  label,
}: {
  children: React.ReactNode;
  big?: boolean;
  className?: string;
  label?: string;
}) {
  return (
    <section className={`hero stack ${big ? "big" : ""} ${className}`} aria-label={label}>
      {children}
    </section>
  );
}
