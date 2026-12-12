import { notFound } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Development-only screens (owner, 12 Dec 2026, late night): every route under /dev is a 404 in production.
 * Each page also checks on its own; this layout covers any page added later.
 */
export default function DevLayout({ children }: { children: ReactNode }) {
  if (process.env.NODE_ENV === "production") notFound();
  return children;
}
