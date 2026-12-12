// A pool fee that cannot be verified (owner, 12 Dec 2026: a Token-2022 transfer fee on either token): the leg is
// low, "Not judged: pool fee unverified", with its own reason; the fee is not used.
import { describe, expect, it } from "vitest";
import { confidence } from "@/engine/confidence";
import { D } from "@/engine/decimal";
import { poolFee, unverifiedFee } from "@/engine/fee";

describe("unverifiedFee", () => {
  const read = poolFee({ dex: "raydium", recordFeePct: null, name: "GP / GLDx", onchain: { feePct: new D("1.25"), isLowerBound: false, source: "onchain" } });

  it("drops the fee, keeps where it was read from, and caps the leg at low with its own label", () => {
    expect(unverifiedFee(read)).toEqual({ feePct: null, feeSource: "onchain", feeIsLowerBound: false, confidenceCap: "low", label: "Not judged: pool fee unverified", unverified: "transfer_fee" });
  });

  it("gives the reason fee_unverified, not fee_unknown", () => {
    const c = confidence({ reference: { kind: "prior_trade", ageSeconds: 3 }, fee: unverifiedFee(read), impact: { source: "fit", confidenceCap: null }, recentTrades: 50 });
    expect(c.level).toBe("low");
    expect(c.reasons.map((r) => r.reason)).toContain("fee_unverified");
    expect(c.reasons.map((r) => r.reason)).not.toContain("fee_unknown");
  });
});
