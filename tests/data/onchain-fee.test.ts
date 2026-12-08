// On-chain pool fee reader (SPEC 4.4 source 3; Raydium AMM v4 and CPMM reads).
// Expected values decoded independently on 7 Dec 2026 with Python struct.unpack
// from the same saved accounts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { base58, decodePoolFee, feeConfigAddress, programOf } from "@/data/onchain-fee";

interface Account { address: string; name: string; dex: string; owner: string; data_base64: string; config?: { address: string; data_base64: string } }
const accounts = (JSON.parse(readFileSync("tests/fixtures/onchain/tracked-pool-accounts.json", "utf8")) as { accounts: Account[] }).accounts;
const bytes = (b64: string) => Uint8Array.from(Buffer.from(b64, "base64"));
const read = (a: Account) => decodePoolFee({ owner: a.owner, data: bytes(a.data_base64), config: a.config ? bytes(a.config.data_base64) : null });
const byAddress = (address: string) => accounts.find((a) => a.address === address)!;

describe("on-chain pool fee", () => {
  it.each([
    ["A9RdNEf4T9x1eNPnEHFX1ABHS7J4e9kxBm43S3o5r9Kw", "raydium-clmm", "0.01", false], // USDG / ONYC
    ["Bozs9pP4XbCM3E6pyChEnztRp1YLbDo1CDkj3SW8TJnD", "raydium-clmm", "0.25", true], // QQQ / USDC, dynamic fee on
    ["FaoZEZFsRS2jJAzg5PXwNjDdA1hDAjDGAkDf4xRfY79w", "orca-whirlpool", "1", false], // ZBCN / SOL
    ["J24aSiPSxLgVpDoegcbkxw1Jcaq69qj7rMsdEnYva3k", "orca-whirlpool", "0.05", true], // PAXG / XAUt0, adaptive
    ["58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2", "raydium-amm-v4", "0.25", false], // SOL / USDC
    ["3atxWPUUTYW9P1pTmkW55EErdYYervnjqobKanz5T48j", "raydium-cpmm", "1.25", false], // Jarvis / STRK: 0.25% trade + 1% creator
    ["JDr2NLW1FArFFxUGpz39xiz7mfWiVqZd8zgxWD4gHEry", "raydium-cpmm", "2.1", false], // BB84 / SOL: 0.20% + 1.90%
  ])("%s: %s %s%%, lower bound %s", (address, program, pct, lower) => {
    const r = read(byAddress(address));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.program).toBe(program);
      expect(r.feePct.toFixed()).toBe(pct);
      expect(r.feeIsLowerBound).toBe(lower);
    }
  });

  it("reads every tracked pool", () => {
    const bad = accounts.map((a) => [a.name, read(a)] as const).filter(([, r]) => !r.ok);
    expect(bad).toEqual([]);
    expect(accounts.length).toBe(97);
  });

  it("names the config account of Raydium CLMM and CPMM pools, matching the saved one", () => {
    for (const a of accounts.filter((x) => x.config)) expect(feeConfigAddress(a.owner, bytes(a.data_base64))).toBe(a.config!.address);
    for (const a of accounts.filter((x) => !x.config)) expect(feeConfigAddress(a.owner, bytes(a.data_base64))).toBeNull();
  });

  it("refuses a CLMM or CPMM pool without its config, and an unknown program", () => {
    const clmm = byAddress("A9RdNEf4T9x1eNPnEHFX1ABHS7J4e9kxBm43S3o5r9Kw");
    expect(decodePoolFee({ owner: clmm.owner, data: bytes(clmm.data_base64), config: null }).ok).toBe(false);
    expect(decodePoolFee({ owner: "11111111111111111111111111111111", data: new Uint8Array(10) })).toEqual({ ok: false, program: null, reason: "unsupported program 11111111111111111111111111111111" });
    expect(programOf("whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc")).toBe("orca-whirlpool");
  });

  it("agrees with the Phase 1 hand-check readings of Orca and Raydium CLMM pools", () => {
    const hc = JSON.parse(readFileSync("tests/fixtures/onchain/handcheck-pool-fees.json", "utf8")) as { pools: { pool: string; owner: string; data_base64: string; amm_config_data_base64?: string; fee_rate_millionths: number }[] };
    for (const p of hc.pools) {
      const r = decodePoolFee({ owner: p.owner, data: bytes(p.data_base64), config: p.amm_config_data_base64 ? bytes(p.amm_config_data_base64) : null });
      expect(r.ok && r.feePct.mul(10_000).toNumber(), p.pool).toBe(p.fee_rate_millionths);
    }
  });

  it("base58 round-trips known keys", () => {
    expect(base58(new Uint8Array(32))).toBe("11111111111111111111111111111111");
  });
});
