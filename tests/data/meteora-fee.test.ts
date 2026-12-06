import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DAMM_V2_PROGRAM, decodeDammV2Fee, decodeDlmmFee, decodeMeteoraFee, DLMM_PROGRAM } from "@/data/meteora-fee";

interface Account { address: string; name: string; dex: string; owner: string; data_base64: string }
const accounts = (JSON.parse(readFileSync("tests/fixtures/onchain/meteora-pools.json", "utf8")) as { accounts: Account[] }).accounts;
const bytes = (a: Account) => Uint8Array.from(Buffer.from(a.data_base64, "base64"));
const find = (name: string, dex: string) => {
  const a = accounts.find((x) => x.name === name && x.dex === dex);
  if (!a) throw new Error(`fixture has no ${name} on ${dex}`);
  return a;
};

// Expected values decoded independently on 6 Dec 2026 with Python struct.unpack
// from the same saved accounts (base_factor × bin_step × 10 × 10^power ÷ 1e9).
describe("Meteora DLMM base fee", () => {
  it.each([
    ["JupSOL / JitoSOL", "0.01"], // bin_step 1, base_factor 10000
    ["zBTC / SOL", "0.4"], // bin_step 160, base_factor 2500
    ["BP / SOL", "0.5"], // bin_step 50, base_factor 10000
  ])("%s reads %s%% as a lower bound (variable fee on)", (name, pct) => {
    const r = decodeDlmmFee(bytes(find(name, "meteora")));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.feePct.toFixed()).toBe(pct);
      expect(r.feeIsLowerBound).toBe(true);
    }
  });

  it("decodes every tracked DLMM pool", () => {
    const dlmm = accounts.filter((a) => a.owner === DLMM_PROGRAM);
    expect(dlmm).toHaveLength(47);
    for (const a of dlmm) {
      const r = decodeDlmmFee(bytes(a));
      expect(r.ok, a.address).toBe(true);
      if (r.ok) expect(r.feePct.gt(0) && r.feePct.lte(10), a.address).toBe(true);
    }
  });

  it("refuses an account that is not an LbPair", () => {
    const b = bytes(find("zBTC / SOL", "meteora"));
    b[0] ^= 0xff;
    expect(decodeDlmmFee(b)).toEqual({ ok: false, reason: "not an LbPair account" });
  });

  it("refuses when bin_step and its seed disagree", () => {
    const b = bytes(find("zBTC / SOL", "meteora"));
    b[80] ^= 0x01;
    expect(decodeDlmmFee(b).ok).toBe(false);
  });
});

describe("Meteora DAMM v2 base fee", () => {
  it("reads a flat 1% fee, exact when the dynamic fee is off", () => {
    const r = decodeDammV2Fee(bytes(find("EXEN / USDC", "meteora-damm-v2")));
    expect(r.ok && r.feePct.toFixed()).toBe("1");
    expect(r.ok && r.feeIsLowerBound).toBe(false);
  });

  it("reads a flat 2% fee as a lower bound when the dynamic fee is on", () => {
    const r = decodeDammV2Fee(bytes(find("ANONCOIN / SOL", "meteora-damm-v2")));
    expect(r.ok && r.feePct.toFixed()).toBe("2");
    expect(r.ok && r.feeIsLowerBound).toBe(true);
  });

  it("leaves a running fee schedule unread", () => {
    const b = bytes(find("EXEN / USDC", "meteora-damm-v2"));
    b[24] = 60; // period_frequency 60
    const r = decodeDammV2Fee(b);
    expect(r.ok).toBe(false);
  });

  it("dispatches by owner and refuses other programs", () => {
    const a = find("EXEN / USDC", "meteora-damm-v2");
    expect(decodeMeteoraFee(DAMM_V2_PROGRAM, bytes(a)).ok).toBe(true);
    expect(decodeMeteoraFee("11111111111111111111111111111111", bytes(a)).ok).toBe(false);
  });
});
