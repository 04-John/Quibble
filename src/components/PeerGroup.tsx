"use client";

import { useEffect, useState } from "react";
import { AuditPeersResponse, type AuditedLeg } from "@/types/api";
import { fmtCount, fmtPct, fmtRank, fmtSignedPct, fmtUsd, shortAddress } from "./format";
import { Skel } from "./Skel";
import { PEER_BAND_TEXT, peerCountsNote, PEERS_AROUND, PEERS_STEP, peerTable, rowsAround } from "./swap-evidence";

type State = { kind: "loading" } | { kind: "table"; data: AuditPeersResponse } | { kind: "none" };
/** "14:32:07", UTC. */
const clock = (unix: number) => new Date(unix * 1000).toISOString().slice(11, 19);

/** The group's size, window and rank as the audit records them: for legs without a peer table. */
function GroupSummary({ leg }: { leg: AuditedLeg }) {
  const side = leg.side === "buy" ? "buys" : "sells";
  return (
    <section className="card stack g3" aria-label="Peer group">
      <div className="row between g3">
        <h2 className="h2">Peer group</h2>
        <span className="sm ink2">
          {fmtCount(leg.peers.count)} {side} in this pool within {leg.peers.windowMinutes} minutes
        </span>
      </div>
      <div className="kv">
        <span>Peer rank</span>
        <i />
        <span>{leg.peers.rank === null ? "Too few comparable trades" : `${fmtRank(leg.peers.rank)} / 100`}</span>
      </div>
      <p className="cap ink2">The share of those trades that executed better than this one, on total cost.</p>
    </section>
  );
}

/**
 * Screen 06's peer group: the table of the peers the leg's verdict used, from
 * `GET /api/audit/peers` (read when the evidence opens, never while an audit runs), with the swap's
 * own row highlighted; two rows either side, widened 25 a side per click. Legs with no table (no verdict, or
 * audits saved before 11 Dec) keep the group's size, window and rank.
 */
export function PeerGroup({ leg, wallet, createdAt }: { leg: AuditedLeg; wallet: string; createdAt: number }) {
  const [state, setState] = useState<State>(leg.peerVerdict ? { kind: "loading" } : { kind: "none" });
  // Rows shown on each side of the swap: 2 at first, then 25 more on each side per click (a busy pool has hundreds).
  const [around, setAround] = useState(PEERS_AROUND);

  useEffect(() => {
    if (!leg.peerVerdict) return;
    const ctrl = new AbortController();
    const q = new URLSearchParams({ address: wallet, createdAt: String(createdAt), tx: leg.txHash, order: String(leg.order) });
    (async () => {
      try {
        const res = await fetch(`/api/audit/peers?${q}`, { signal: ctrl.signal });
        const parsed = AuditPeersResponse.safeParse(res.ok ? await res.json() : null);
        setState(parsed.success ? { kind: "table", data: parsed.data } : { kind: "none" });
      } catch {
        if (!ctrl.signal.aborted) setState({ kind: "none" });
      }
    })();
    return () => ctrl.abort();
  }, [leg.peerVerdict, leg.txHash, leg.order, wallet, createdAt]);

  if (state.kind === "none") return <GroupSummary leg={leg} />;
  const verdict = leg.peerVerdict;
  const side = leg.side === "buy" ? "buys" : "sells";

  if (state.kind === "loading") {
    return (
      <section className="card flush" aria-label="Peer group" aria-busy="true">
        <div className="head row between g3">
          <h2 className="h2">Peer group</h2>
          <Skel w={220} />
        </div>
        <div className="pad stack g3" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skel key={i} w="100%" />
          ))}
        </div>
      </section>
    );
  }

  const { data } = state;
  const rows = peerTable(data, leg, `You · ${shortAddress(wallet)}`);
  const shown = rowsAround(rows, around);
  const hidden = rows.length - shown.length;
  const sizes = data.peers.map((p) => p.sizeUsd);
  const total = data.basis === "total_cost";
  return (
    <section className="card flush" aria-label="Peer group">
      <div className="head row between g3">
        <h2 className="h2">Peer group</h2>
        <span className="sm ink2">
          {fmtCount(data.peers.length)} {side} compared for the verdict, within {data.windowMinutes} minutes
          {sizes.length > 0 && `, ${fmtUsd(Math.min(...sizes))} to ${fmtUsd(Math.max(...sizes))}`}
        </span>
      </div>
      {verdict && (
        <div className="pad row between g3 border-b border-line">
          <span className="h3">{PEER_BAND_TEXT[verdict.band]}</span>
          <span className="sm ink2">
            {fmtSignedPct(verdict.gapPct)} against the peers&apos; median{verdict.feeMayVary ? " · fee may vary" : ""}
          </span>
        </div>
      )}
      <div className="scroll">
        <div className="tr th c-peers label">
          <span>Time, UTC</span>
          <span>Trader</span>
          <span className="r">Size</span>
          <span className="r">{total ? "Total cost" : "Against median"}</span>
          <span className="r">Position</span>
        </div>
        <div className="rows">
          {shown.map((r) => (
            <div key={r.key} className={`tr c-peers ${r.you ? "sel" : ""}`}>
              <span className={`mono sm ${r.you ? "" : "ink2"}`}>{clock(r.timestamp)}</span>
              <span className="mono sm">{r.trader}</span>
              <span className="mono sm r">{fmtUsd(r.sizeUsd)}</span>
              <span className="mono sm r">{r.costPct === null ? "Fee unknown" : total ? fmtPct(r.costPct) : fmtSignedPct(r.costPct)}</span>
              <span className={`mono sm r ${r.you ? "" : "ink2"}`}>
                {r.position} of {rows.length}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="head stack g1 border-t border-line !border-b-0">
        <p className="cap ink2">{peerCountsNote({ rankPeers: leg.peers.count, rankWindow: leg.peers.windowMinutes, rank: leg.peers.rank, verdictPeers: data.peers.length, verdictWindow: data.windowMinutes })}</p>
        {hidden > 0 && (
          <span className="row between g3">
            <button type="button" className="link" onClick={() => setAround((a) => a + PEERS_STEP)}>
              {hidden <= 2 * PEERS_STEP ? `Show all ${fmtCount(data.peers.length)} peers` : `Show ${2 * PEERS_STEP} more peers`}
            </button>
            <span className="cap ink2">
              {fmtCount(shown.length - 1)} of {fmtCount(data.peers.length)} peers shown
            </span>
          </span>
        )}
        {!total && <p className="cap ink2">The pool fee is not known, so each trade is compared on its price against the peers&apos; median, where the fee cancels.</p>}
      </div>
    </section>
  );
}
