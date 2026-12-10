import Link from "next/link";
import { Icon, type IconName } from "./Icon";

/** A round 38px icon button (42px at phone width) with an accessible label. */
export function IconButton({ icon, label, href, onClick }: { icon: IconName; label: string; href?: string; onClick?: () => void }) {
  if (href) {
    return (
      <Link className="ico" href={href} aria-label={label}>
        <Icon name={icon} />
      </Link>
    );
  }
  return (
    <button type="button" className="ico" onClick={onClick} aria-label={label}>
      <Icon name={icon} />
    </button>
  );
}
