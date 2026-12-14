"use client";

import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";

// Controls a keyboard user can reach, skipping ones hidden at this width (desk-only, phone-only).
const focusable = (root: HTMLElement | null) =>
  root
    ? [...root.querySelectorAll<HTMLElement>("a[href],button,input,[tabindex]:not([tabindex='-1'])")].filter(
        (el) => el.getClientRects().length > 0,
      )
    : [];

/**
 * Dialog (DESIGN.md, Components): 430px, 22px radius, a title row with a round close button, at most
 * two pill actions. The scrim fades and the panel pops from 0.96 scale; at phone width it becomes a
 * sheet that rises from the bottom (stylesheet). Escape, the scrim and the close button all close it;
 * focus moves into the panel and returns to the opener on close.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  wide = false,
  className = "",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  /** 520px instead of 430px, for a dialog that holds a card (08 Share). */
  wide?: boolean;
  /** Extra classes on the panel (the receipt dialog scrolls when the window is short). */
  className?: string;
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  // The portal needs document.body, so nothing renders on the server, even when opened at once.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    focusable(panel.current)[0]?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab" || !panel.current) return;
      const items = focusable(panel.current);
      if (items.length === 0) return;
      const [head, tail] = [items[0], items[items.length - 1]];
      if (e.shiftKey && document.activeElement === head) {
        e.preventDefault();
        tail.focus();
      } else if (!e.shiftKey && document.activeElement === tail) {
        e.preventDefault();
        head.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;
  return createPortal(
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panel} className={`modal ${wide ? "max-w-[520px]" : ""} ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="row between head pr-2 max-sm:pr-4">
          <h2 className="h2" id={titleId}>
            {title}
          </h2>
          <button type="button" className="ico" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
