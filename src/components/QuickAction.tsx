import Link from "next/link";
import { Icon, type IconName } from "./Icon";

/** Quick action on the hero card: a 44px translucent circle with an 18px icon and a label under it. Four at most. */
export function QuickAction({ icon, label, href, onClick }: { icon: IconName; label: string; href?: string; onClick?: () => void }) {
  const inner = (
    <>
      <span>
        <Icon name={icon} size={22} />
      </span>
      {label}
    </>
  );
  if (href) {
    return (
      <Link className="qa" href={href}>
        {inner}
      </Link>
    );
  }
  return (
    <button type="button" className="qa" onClick={onClick}>
      {inner}
    </button>
  );
}
