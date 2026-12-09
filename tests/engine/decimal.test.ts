// CLAUDE.md rule 6: one Decimal configuration (50 significant digits) for the engine.
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { D, dec, median } from "@/engine/decimal";

describe("dec", () => {
  it("parses API strings exactly", () => {
    expect(dec("535.556446691262752721498823407498236417567817").toString()).toBe("535.556446691262752721498823407498236417567817");
  });

  it("returns the engine's own decimals as they are (immutable, same configuration)", () => {
    const x = new D("1.5");
    expect(dec(x)).toBe(x);
  });

  it("converts a decimal of another configuration through its exact string", () => {
    const y = dec(new Decimal("0.1"));
    expect(y).toBeInstanceOf(D);
    expect(y.toString()).toBe("0.1");
  });

  it("divides to 50 significant digits", () => {
    expect(dec(1).div(3).toString()).toBe("0." + "3".repeat(50));
  });
});

describe("median", () => {
  it("is null for an empty list", () => {
    expect(median([])).toBeNull();
  });
  it("takes the middle value of an odd count, whatever the order", () => {
    expect(median(["3", 1, "2"])!.toString()).toBe("2");
  });
  it("takes the mean of the two middle values of an even count", () => {
    expect(median(["4", "1", "2", "10"])!.toString()).toBe("3");
  });
});
