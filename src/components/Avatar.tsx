export type AvatarTone = "yellow" | "green" | "beige" | "ink" | "soft";

/** Token avatars rotate through yellow, green, beige, ink and soft grey (DESIGN.md, Colors). */
export const AVATAR_ROTATION: AvatarTone[] = ["yellow", "green", "beige", "ink", "soft"];

/** Avatar (DESIGN.md, Components): a 36px circle with a short code at 10px weight 700. */
export function Avatar({ code, tone = "yellow", large = false, className = "" }: { code: string; tone?: AvatarTone; large?: boolean; className?: string }) {
  const cls = { yellow: "", green: "g", beige: "b", ink: "k", soft: "s" }[tone];
  return (
    <span className={`avatar ${cls} ${large ? "lg" : ""} ${className}`} aria-hidden="true">
      {code}
    </span>
  );
}
