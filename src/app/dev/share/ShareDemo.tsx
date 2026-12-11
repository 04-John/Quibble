"use client";

import { useState } from "react";
import { ShareDialog } from "@/components/ShareDialog";
import type { AuditResponse } from "@/types/api";

// Development only: 08 opened over a stand-in report, from the hand-check audit.
export function ShareDemo({ audit }: { audit: AuditResponse }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" className="btn self-start" onClick={() => setOpen(true)}>
        Share
      </button>
      <ShareDialog audit={audit} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
