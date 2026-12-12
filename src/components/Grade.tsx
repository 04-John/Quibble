import type { AuditedLeg } from "@/types/api";

/**
 * Grade (DESIGN.md, Components): a 26px circle. A and B on green wash, C on soft grey, D and F inverted
 * to ink. A leg the engine could not judge has no grade; the caller shows "Not judged" instead.
 */
export function Grade({ grade, size, label = "Grade", title }: { grade: NonNullable<AuditedLeg["grade"]>; size?: "xl"; label?: string; title?: string }) {
  const cls = grade === "A" || grade === "B" ? "good" : grade === "C" ? "" : "bad";
  return (
    <span className={`grade ${cls} ${size ?? ""}`} aria-label={`${label} ${grade}`} title={title}>
      {grade}
    </span>
  );
}
