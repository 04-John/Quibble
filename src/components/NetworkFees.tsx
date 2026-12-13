"use client";

import { useEffect, useState } from "react";
import { SwapFeesResponse } from "@/types/api";
import { FEES_UNREAD, feesLines } from "./network-fees";
import { Skel } from "./Skel";

export type FeesState = { kind: "loading" } | { kind: "ready"; fees: SwapFeesResponse } | { kind: "unread" };

/**
 * Screen 06's network fee and tips (owner, 13 Dec 2026; SPEC 4.10), read once from `GET /api/swap-fees` when the page
 * opens, and shown apart from the cost split: they are outside the extra cost. Nothing when the route has no answer
 * (404: the flag is off or the transaction is unknown).
 */
export function NetworkFees({ signature }: { signature: string }) {
  const [state, setState] = useState<FeesState | null>({ kind: "loading" });
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/swap-fees?tx=${encodeURIComponent(signature)}`, { signal: ctrl.signal });
        if (res.status === 404) return setState(null);
        const parsed = SwapFeesResponse.safeParse(res.ok ? await res.json() : null);
        setState(parsed.success ? { kind: "ready", fees: parsed.data } : { kind: "unread" });
      } catch {
        if (!ctrl.signal.aborted) setState({ kind: "unread" });
      }
    })();
    return () => ctrl.abort();
  }, [signature]);
  return state ? <NetworkFeesCard state={state} /> : null;
}

/** The card itself, for each state. */
export function NetworkFeesCard({ state }: { state: FeesState }) {
  return (
    <section className="card stack g2" aria-label="Network fee and tips" data-network-fees={state.kind}>
      {state.kind === "loading" && (
        <>
          <Skel w="60%" h={16} />
          <Skel w="40%" />
        </>
      )}
      {state.kind === "unread" && <p className="sm ink2">{FEES_UNREAD}</p>}
      {state.kind === "ready" && <FeesText fees={state.fees} />}
    </section>
  );
}

function FeesText({ fees }: { fees: SwapFeesResponse }) {
  const { line, parts } = feesLines(fees);
  return (
    <>
      <p>{line}</p>
      <p className="cap ink2">{parts}. Paid to the network, not to the pool, so not part of the fee, impact or extra cost above.</p>
    </>
  );
}
