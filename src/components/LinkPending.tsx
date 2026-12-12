"use client";

import { useLinkStatus } from "next/link";
import { useEffect } from "react";

/**
 * Placed inside a `<Link>`: reports while that link's navigation is pending, and reports it ended when the
 * navigation finishes or the link goes away. Lets a page swap to its next page's skeleton on the click
 * itself, before the router has the next page's shell (DESIGN.md, Skeletons: never a stale screen).
 */
export function LinkPending({ onPending }: { onPending: (pending: boolean) => void }) {
  const { pending } = useLinkStatus();
  useEffect(() => {
    if (!pending) return;
    onPending(true);
    return () => onPending(false);
  }, [pending, onPending]);
  return null;
}
