"use client";

import { useState } from "react";
import { useConnect } from "@/components/ConnectProvider";
import { Segmented } from "@/components/Segmented";
import { useToast } from "@/components/ToastProvider";

/** Development only: the interactive controls on the parts page (dialog, toast, segmented filter). */
export function PartsControls() {
  const { open } = useConnect();
  const toast = useToast();
  const [filter, setFilter] = useState<"all" | "worst" | "high">("all");
  return (
    <div className="card stack g4">
      <span className="label">Actions</span>
      <div className="row g2">
        <button type="button" className="btn pri" onClick={open}>
          Open the dialog
        </button>
        <button type="button" className="btn" onClick={() => toast("Toast from the parts page")}>
          Show a toast
        </button>
      </div>
      <div className="self-start">
        <Segmented
          label="Filter swaps"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All" },
            { value: "worst", label: "Worst first" },
            { value: "high", label: "High confidence" },
          ]}
        />
      </div>
      <a className="link self-start" href="#table">
        Text link
      </a>
    </div>
  );
}
