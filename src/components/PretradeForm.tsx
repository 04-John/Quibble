"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import type { PretradeResponse } from "@/types/api";
import { fmtCount } from "./format";
import { checkHref, MAX_SIZE, presetShort, SIZE_PRESETS } from "./pretrade-data";
import { Segmented } from "./Segmented";

type Side = PretradeResponse["side"];

const SIDES: { value: Side; label: string }[] = [
  { value: "buy", label: "Buy" },
  { value: "sell", label: "Sell" },
];

/**
 * Screen 12's side and size (M10 with `phone`): the side, a size in USD and the $100 / $1,000 / $10,000
 * presets. Each change replaces the address (`/check/[mint]?size=…&side=…`) in place, and the page reads
 * the check again. Without JavaScript the size still submits as a plain form. The parent keys it by size,
 * so the input starts again from each new size.
 */
export function PretradeForm({ mint, sizeUsd, side, phone = false }: { mint: string; sizeUsd: number; side: Side; phone?: boolean }) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState(fmtCount(sizeUsd));
  const [bad, setBad] = useState(false);
  const [pending, startTransition] = useTransition();

  const go = (size: number, s: Side) => startTransition(() => router.replace(checkHref(mint, size, s), { scroll: false }));
  const submit = () => {
    const n = Number(text.replace(/[$,\s]/g, ""));
    if (!Number.isFinite(n) || n <= 0 || n > MAX_SIZE) return setBad(true);
    setBad(false);
    if (n !== sizeUsd) go(n, side);
  };
  const presets = (
    <div className="row g2" role="group" aria-label="Size presets">
      {SIZE_PRESETS.map((p) => (
        <button key={p} type="button" className={`btn ${p === sizeUsd ? "on" : ""}`} aria-pressed={p === sizeUsd} onClick={() => go(p, side)}>
          {phone ? presetShort(p) : `$${fmtCount(p)}`}
        </button>
      ))}
    </div>
  );

  if (phone) {
    return (
      <div className="row g2 between" aria-busy={pending || undefined}>
        <Segmented options={SIDES} value={side} onChange={(s) => go(sizeUsd, s)} label="Side" />
        {presets}
      </div>
    );
  }
  return (
    <form
      action={`/check/${mint}`}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="stack g2"
      aria-busy={pending || undefined}
    >
      <div className="row g3 end">
        <div className="stack g2">
          <span className="label">Side</span>
          <Segmented options={SIDES} value={side} onChange={(s) => go(sizeUsd, s)} label="Side" />
          <input type="hidden" name="side" value={side} />
        </div>
        <div className="stack g2">
          <label className="label" htmlFor={id}>
            Size, USD
          </label>
          <input
            id={id}
            name="size"
            className={`input w-[150px] ${bad ? "bad" : ""}`}
            inputMode="decimal"
            autoComplete="off"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={submit}
            aria-invalid={bad || undefined}
            aria-describedby={bad ? `${id}-bad` : undefined}
          />
        </div>
        {presets}
      </div>
      {bad && (
        <span id={`${id}-bad`} className="sm" role="alert">
          Enter a size in USD above $0, up to ${fmtCount(MAX_SIZE)}.
        </span>
      )}
      {pending && <span className="sm ink2">Checking…</span>}
    </form>
  );
}
