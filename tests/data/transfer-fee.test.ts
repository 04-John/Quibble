// Token-2022 transfer fees (owner, 12 Dec 2026): a pool with a transfer-fee token on either side has its fee
// unverified, because the method's pool fee leaves the transfer fee out (Phase 5 fee convention check, GP / GLDx).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { transferFeeBps } from "@/data/onchain-fee";

const fx = JSON.parse(readFileSync(join(__dirname, "..", "fixtures", "onchain", "mints-transfer-fee.json"), "utf8")) as { mints: Record<string, { owner: string; dataBase64: string }> };
const mint = (k: string) => ({ owner: fx.mints[k].owner, data: Uint8Array.from(Buffer.from(fx.mints[k].dataBase64, "base64")) });

describe("transferFeeBps", () => {
  it("reads a Token-2022 mint's transfer fee in basis points (GP: 3%)", () => {
    expect(transferFeeBps(mint("gp"))).toBe(300);
  });
  it("is 0 for a Token-2022 mint without the extension (GLDx) and for a classic SPL token (USDC)", () => {
    expect(transferFeeBps(mint("gldx"))).toBe(0);
    expect(transferFeeBps(mint("usdc"))).toBe(0);
  });
  it("is null for an account that is not a mint of either token program", () => {
    expect(transferFeeBps({ owner: "11111111111111111111111111111111", data: new Uint8Array(82) })).toBeNull();
  });
});
