import { describe, expect, it } from "vitest";
import { imitationPair } from "../../scripts/select-pools-rules";

describe("imitation pair rule", () => {
  it.each([
    ["SNDK", "SNDK"],
    ["CYPHERCAT", "CYPH"],
    ["wNEAR", "NEARKAT"],
    ["INJ", "NINJACAT"],
    ["NVDA", "NVDAx"],
  ])("flags %s / %s", (a, b) => expect(imitationPair(a, b)).not.toBeNull());

  it.each([
    ["bSOL", "mSOL"],
    ["xBTC", "WBTC"],
    ["PSOL", "SOL"],
    ["USDS", "USDC"],
    ["USDC", "USDT"],
    ["JupSOL", "JitoSOL"],
    ["zBTC", "cbBTC"],
    ["SOL", "USDC"],
    ["GP", "GLDx"],
  ])("keeps %s / %s", (a, b) => expect(imitationPair(a, b)).toBeNull());
});
