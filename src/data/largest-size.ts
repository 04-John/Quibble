// The engine's largest size under 1% (owner, 13 Dec 2026, item 3) as the API gives it: the engine's whole cents.
import type { LargestSize as EngineLargestSize } from "@/engine/pretrade";
import type { LargestSize } from "@/types/api";

export function largestOut(l: EngineLargestSize): LargestSize {
  if (l.kind === "none") return l;
  return { ...l, sizeUsd: l.sizeUsd.toNumber() } as LargestSize;
}
