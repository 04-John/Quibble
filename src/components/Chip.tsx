/** Chip (DESIGN.md, Components): a 24px pill, 12px weight 600, in soft grey, green wash, yellow, ink or yellow wash. */
export function Chip({ children, tone = "soft", className = "", title }: { children: React.ReactNode; tone?: "soft" | "green" | "yellow" | "ink" | "wash"; className?: string; title?: string }) {
  const cls = { soft: "", green: "sig", yellow: "hi", ink: "solid", wash: "bg-highlight-wash" }[tone];
  return (
    <span className={`tag ${cls} ${className}`} title={title}>
      {children}
    </span>
  );
}
