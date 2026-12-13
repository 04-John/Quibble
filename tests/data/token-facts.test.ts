// Token facts (owner, 13 Dec 2026; SPEC 4.9 "Token facts"), from real responses saved on 13 Dec 2026:
// tests/fixtures/onchain/mint-parsed-*.json (getAccountInfo, jsonParsed) and tests/fixtures/coingecko/token-info-*.json.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const recordCalls = vi.fn(async () => undefined);
vi.mock("@/data/db", () => ({ recordCalls: (...a: unknown[]) => recordCalls(...(a as [])) }));
const { mintFacts, honeypotFact, tokenFacts, clearTokenFactsCache, SLOTS_PER_EPOCH } = await import("@/data/token-facts");
import type { CoinGeckoClient } from "@/data/coingecko";

const load = (dir: string, name: string) => JSON.parse(readFileSync(join(__dirname, "..", "fixtures", dir, `${name}.json`), "utf8")).response;
const read = (name: string) => {
  const r = load("onchain", `mint-parsed-${name}`).result;
  return { slot: r.context.slot as number, value: r.value as { owner: string; data: unknown } | null };
};
const honeypotRaw = (name: string) => load("coingecko", `token-info-${name}`).data.attributes.is_honeypot;

describe("mintFacts (getAccountInfo, jsonParsed)", () => {
  it("BONK and WIF (SPL Token): both authorities renounced, no transfer fee", () => {
    for (const t of ["bonk", "wif"]) expect(mintFacts(read(t))).toEqual({ mintAuthority: "renounced", freezeAuthority: "renounced", transferFeeBps: 0 });
  });

  it("USDC: both authorities active, no transfer fee", () => {
    expect(mintFacts(read("usdc"))).toEqual({ mintAuthority: "active", freezeAuthority: "active", transferFeeBps: 0 });
  });

  it("a Token-2022 mint with no transfer-fee extension (Stacymas): fee 0", () => {
    expect(mintFacts(read("stacymas"))).toEqual({ mintAuthority: "renounced", freezeAuthority: "renounced", transferFeeBps: 0 });
  });

  it("OPENAI (Token-2022): authorities active; the fee in effect at the read's epoch is the newer one, 100 bp", () => {
    const r = read("openai");
    // Read at slot 481,058,517: epoch 1,113, after the newer fee's epoch 1,050 (older 500 bp from epoch 1,048).
    expect(Math.floor(r.slot / SLOTS_PER_EPOCH)).toBe(1113);
    expect(mintFacts(r)).toEqual({ mintAuthority: "active", freezeAuthority: "active", transferFeeBps: 100 });
  });

  it("before the newer fee's epoch, the older fee is in effect", () => {
    expect(mintFacts({ ...read("openai"), slot: 1049 * SLOTS_PER_EPOCH }).transferFeeBps).toBe(500);
    expect(mintFacts({ ...read("openai"), slot: 1050 * SLOTS_PER_EPOCH }).transferFeeBps).toBe(100);
  });

  it("is unknown, never guessed, when the read failed, the account is missing or is not a mint", () => {
    const unknown = { mintAuthority: "unknown", freezeAuthority: "unknown", transferFeeBps: null };
    expect(mintFacts(null)).toEqual(unknown);
    expect(mintFacts({ slot: 1, value: null })).toEqual(unknown);
    expect(mintFacts({ slot: 1, value: { owner: "x", data: ["AAAA", "base64"] } })).toEqual(unknown);
    const account = read("bonk");
    const notMint = structuredClone(account);
    (notMint.value!.data as { parsed: { type: string } }).parsed.type = "account";
    expect(mintFacts(notMint)).toEqual(unknown);
  });

  it("a transfer-fee extension it cannot read gives an unknown fee, the authorities still read", () => {
    const r = structuredClone(read("openai"));
    const ext = (r.value!.data as { parsed: { info: { extensions: { extension: string; state: unknown }[] } } }).parsed.info.extensions;
    ext.find((e) => e.extension === "transferFeeConfig")!.state = { odd: true };
    expect(mintFacts(r)).toEqual({ mintAuthority: "active", freezeAuthority: "active", transferFeeBps: null });
  });
});

describe("honeypotFact (CoinGecko token info is_honeypot)", () => {
  it("every saved token reads 'unknown', as CoinGecko gives it", () => {
    for (const t of ["bonk", "wif", "usdc", "openai", "stacymas"]) {
      expect(honeypotRaw(t)).toBe("unknown");
      expect(honeypotFact(honeypotRaw(t))).toBe("unknown");
    }
  });

  it("maps yes and no as given; anything else is unknown", () => {
    expect(honeypotFact("yes")).toBe("yes");
    expect(honeypotFact("no")).toBe("no");
    expect(honeypotFact(true)).toBe("yes");
    expect(honeypotFact(false)).toBe("no");
    for (const v of [undefined, null, "maybe", 1]) expect(honeypotFact(v)).toBe("unknown");
  });
});

describe("tokenFacts: one cached read", () => {
  const MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
  const info = vi.fn();
  const client = { tokenInfo: (a: unknown) => info(a) } as unknown as CoinGeckoClient;
  const account = vi.fn();
  beforeEach(() => {
    clearTokenFactsCache();
    info.mockReset().mockResolvedValue({ isHoneypot: honeypotRaw("bonk") });
    account.mockReset().mockResolvedValue(read("bonk"));
  });

  it("reads once, then serves the cache for 15 minutes", async () => {
    const want = { mintAuthority: "renounced", freezeAuthority: "renounced", transferFeeBps: 0, honeypot: "unknown", readAt: 1000 };
    expect(await tokenFacts({ client, mint: MINT, now: 1000, readAccount: account })).toEqual(want);
    expect(await tokenFacts({ client, mint: MINT, now: 1000 + 899, readAccount: account })).toEqual(want);
    expect(account).toHaveBeenCalledTimes(1);
    expect(info).toHaveBeenCalledTimes(1);
    expect(recordCalls).toHaveBeenCalledWith("pretrade", expect.anything());
    await tokenFacts({ client, mint: MINT, now: 1000 + 900, readAccount: account });
    expect(account).toHaveBeenCalledTimes(2);
  });

  it("a failed source gives unknown for its facts only, and nothing is cached", async () => {
    info.mockRejectedValue(new Error("HTTP 500"));
    expect(await tokenFacts({ client, mint: MINT, now: 1000, readAccount: account })).toMatchObject({ mintAuthority: "renounced", honeypot: "unknown" });
    account.mockRejectedValue(new Error("rpc"));
    info.mockResolvedValue({ isHoneypot: "no" });
    expect(await tokenFacts({ client, mint: MINT, now: 1001, readAccount: account })).toEqual({ mintAuthority: "unknown", freezeAuthority: "unknown", transferFeeBps: null, honeypot: "no", readAt: 1001 });
    expect(account).toHaveBeenCalledTimes(2);
  });
});
