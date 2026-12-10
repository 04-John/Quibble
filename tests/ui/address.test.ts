import { describe, expect, it } from "vitest";
import { isSolanaAddress } from "@/components/address";

describe("isSolanaAddress", () => {
  it("accepts 32-byte base58 addresses", () => {
    expect(isSolanaAddress("Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE")).toBe(true);
    expect(isSolanaAddress("So11111111111111111111111111111111111111112")).toBe(true);
    expect(isSolanaAddress("  Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE ")).toBe(true);
  });

  it("rejects dashes, spaces, characters outside base58 and wrong lengths", () => {
    expect(isSolanaAddress("7xKp9fQz-not-an-address")).toBe(false);
    expect(isSolanaAddress("Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44z0")).toBe(false);
    expect(isSolanaAddress("Czfq3xZZ DmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE")).toBe(false);
    expect(isSolanaAddress("")).toBe(false);
    expect(isSolanaAddress("p216Ji6Fd7gtaqufGiaoQU2LvWiMU2Z3G9mfmDkcMrsbMcQBzGV42K23XZ5JTVmXXR4we1SJG5ax2LUUGvYXtDh")).toBe(false);
  });
});
