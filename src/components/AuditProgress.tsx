import Link from "next/link";
import type { AuditJob, AuditStep } from "@/types/api";
import { fmtCount, shortAddress } from "./format";
import { Icon } from "./Icon";
import { LEG_ROW_COLUMNS, LegRow } from "./LegRow";
import { PhoneLegRow } from "./PhoneLegRow";
import { Skel } from "./Skel";
import { SkelPhoneRows } from "./SkelPhoneRows";
import { TableRow } from "./TableRow";
import { AUDIT_START } from "./last-wallet";

const ORDER: AuditStep[] = ["find_swaps", "load_trades", "measure", "rank"];

function Step({ state, title, note }: { state: "done" | "now" | "wait"; title: string; note: string }) {
  return (
    <div className={`step ${state}`} aria-current={state === "now" ? "step" : undefined}>
      <b>{state === "done" && <Icon name="tick" size={14} />}</b>
      <span className="grow">
        <span className="h3">{title}</span>
        <br />
        <span className={`sm ${state === "wait" ? "" : "ink2"}`}>{note}</span>
      </span>
    </div>
  );
}

function swapsNote(job: AuditJob | null, short: boolean): string {
  if (!job || job.legsFound === null) return "Looking through the last 30 days";
  const n = fmtCount(job.legsFound);
  if (job.moreSwaps) return `The ${n} most recent swaps`;
  return short ? `${n} in the last 30 days` : `${n} ${job.legsFound === 1 ? "swap" : "swaps"} in the last 30 days`;
}

/** The four steps (SPEC 6 flow), each done, in progress or waiting, from the job's `step`. */
function Steps({ job, short }: { job: AuditJob | null; short: boolean }) {
  const at = ORDER.indexOf(job?.step ?? "find_swaps");
  const state = (i: number) => (i < at ? "done" : i === at ? "now" : "wait");
  const pools = job?.pools ?? null;
  return (
    <div className="stack">
      <Step state={state(0)} title="Find your swaps" note={swapsNote(job, short)} />
      <Step
        state={state(1)}
        title={short ? "Load surrounding trades" : "Load the trades around each one"}
        note={state(1) === "wait" ? "Waiting" : pools === null ? "Finding the pools" : `${fmtCount(pools)} ${pools === 1 ? "pool" : "pools"}`}
      />
      <Step state={state(2)} title="Measure each swap" note={state(2) === "wait" ? "Waiting" : short ? "Reference, fee, expected impact" : "Reference price, fee, expected impact"} />
      <Step state={state(3)} title="Rank against peers" note={state(3) === "wait" ? "Waiting" : "Comparing with trades in the same pool"} />
    </div>
  );
}

/**
 * Screen 04 Audit in progress (M3 at phone width): the live count of swaps measured out of those
 * found (`legsDone` / `legsFound`), the four steps, and the measured swaps filling in, newest first.
 * `job` is null until the first poll answers. Cancel leaves for the home page; the audit carries on
 * on the server and is saved, so a later visit loads it at once.
 */
export function AuditProgress({ wallet, job }: { wallet: string; job: AuditJob | null }) {
  const found = job?.legsFound ?? null;
  const done = job?.legsDone ?? 0;
  const waiting = found === null ? 4 : Math.min(4, Math.max(0, found - done));
  const count = (
    <span className="row g3" role="status" aria-live="polite" aria-atomic="true">
      <span className="pulse" aria-hidden="true" />
      <span className="num-xl">
        {fmtCount(done)}
        {found !== null && <span className="num-md ink3"> / {fmtCount(found)}</span>}
      </span>
      <span className="sr-only">swaps processed</span>
    </span>
  );
  return (
    <>
      <div className="prog" role="progressbar" aria-label="Audit in progress">
        <i />
      </div>
      <main className="wrap stack g10 pt16 pb16 enter no-tabs max-sm:gap-5 max-sm:pt-3">
        <div className="row between g4 items-end flex-nowrap">
          <div className="stack g2 max-sm:gap-0">
            <span className="label">
              <span className="desk-only">Auditing wallet</span>
              <span className="phone-only">Auditing</span>
            </span>
            <h1 className="num-lg max-sm:text-[21px]" title={wallet}>
              {shortAddress(wallet)}
            </h1>
          </div>
          <Link className="btn max-sm:bg-transparent" href={AUDIT_START}>
            Cancel
          </Link>
        </div>

        <div className="split g6 desk-only">
          <section className="side card stack g4" aria-label="Progress">
            {count}
            <p className="ink2">Swaps processed. Results appear as each one is measured.</p>
            <Steps job={job} short={false} />
          </section>
          <section className="main card flush" aria-label="Swaps so far">
            <div className="head row between">
              <h2 className="h2">Swaps</h2>
              <span className="label">Filling in</span>
            </div>
            <div className="rows">
              {(job?.legs ?? []).map((leg) => (
                <LegRow key={`${leg.txHash}:${leg.order}`} leg={leg} />
              ))}
              {Array.from({ length: waiting }, (_, i) => (
                <TableRow key={`wait-${i}`} columns={LEG_ROW_COLUMNS}>
                  <Skel w={80} />
                  <Skel w={[120, 96, 132, 104][i]} />
                  <Skel w="100%" />
                  <Skel w="100%" />
                  <Skel w={26} />
                </TableRow>
              ))}
            </div>
          </section>
        </div>

        <div className="stack g5 phone-only">
          <div className="stack g2">
            {count}
            <p className="ink2">Swaps processed. Results appear as each one is measured.</p>
          </div>
          <div className="card stack px-4 py-1">
            <Steps job={job} short />
          </div>
          {/* The swaps list filling in: measured swaps as M5 rows, M15's skeleton rows for the rest (owner, 11 Dec 2026). */}
          <section className="stack g2" aria-label="Swaps" aria-busy="true">
            <span className="row between">
              <h2 className="h2">Swaps</h2>
              <span className="label">Filling in</span>
            </span>
            <div>
              {(job?.legs ?? []).map((leg) => (
                <PhoneLegRow key={`${leg.txHash}:${leg.order}`} leg={leg} />
              ))}
              <SkelPhoneRows rows={waiting} />
            </div>
          </section>
        </div>

        <p className="sm ink3 desk-only">A first audit of a busy wallet can take a few minutes. A repeat visit loads at once.</p>
      </main>
    </>
  );
}
