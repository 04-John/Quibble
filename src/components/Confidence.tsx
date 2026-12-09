import type { AuditedLeg } from "@/types/api";

const LABEL = { high: "High", medium: "Medium", low: "Low" } as const;

/** Confidence marker: a filled, half-filled or empty dot with the level beside it (SPEC 4.6). */
export function Confidence({ level, label }: { level: AuditedLeg["confidence"]; label?: string }) {
  const cls = level === "high" ? "" : level === "medium" ? "med" : "low";
  return <span className={`conf ${cls}`}>{label ?? `${LABEL[level]} confidence`}</span>;
}
