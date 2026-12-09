import type { AuditedLeg } from "@/types/api";
import { Chip } from "./Chip";
import { Grade } from "./Grade";

/** The grade cell of a swap row: the grade, or a "Not judged" chip when the engine gave none. Never blank. */
export function LegGrade({ grade }: { grade: AuditedLeg["grade"] }) {
  return grade ? <Grade grade={grade} /> : <Chip className="whitespace-nowrap">Not judged</Chip>;
}
