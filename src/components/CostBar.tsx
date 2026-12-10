import { costBarLabel, costShares } from "./cost-shares";

const CLASS = { fee: "k-fee", impact: "k-imp", unexplained: "k-un", better: "k-good" } as const;

/**
 * Cost bar (DESIGN.md, Components): three pill segments with 4px gaps (fee, expected impact,
 * unexplained), growing from the leading edge 80ms apart. 22px on a hero card (44px for the headline),
 * 8px inside a list card. On the hero card the unexplained segment is yellow. Always pair it with
 * labels or chips that name the parts. Draws nothing when any part was not judged.
 */
export function CostBar({
  feePct,
  impactPct,
  unexplainedPct,
  size = "hero",
  onHero = false,
}: {
  feePct: number | null;
  impactPct: number | null;
  unexplainedPct: number | null;
  size?: "headline" | "hero" | "list";
  onHero?: boolean;
}) {
  const segments = costShares(feePct, impactPct, unexplainedPct);
  if (!segments) return null;
  const height = size === "headline" ? "h-[44px] max-h-none" : size === "list" ? "h-2" : "";
  return (
    <span className={`costbar ${height}`} role="img" aria-label={costBarLabel(segments)}>
      {segments.map((s) => (
        <i
          key={s.part}
          className={`${CLASS[s.part]} ${onHero && s.part === "unexplained" ? "bg-highlight" : ""}`}
          style={{ width: `${s.share}%` }}
        />
      ))}
    </span>
  );
}
