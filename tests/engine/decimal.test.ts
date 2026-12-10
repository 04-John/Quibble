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

// Speed (owner, 10 Dec 2026): the median orders values by their nearest double first and settles
// only ties with exact decimal comparison. Doubles keep the order of the decimals they round from,
// so the result must equal a full decimal sort, even for values a double cannot tell apart.
describe("median matches a full decimal sort", () => {
  const exact = (values: string[]) => {
    const v = values.map((x) => dec(x)).sort((a, b) => a.comparedTo(b));
    const n = v.length;
    return (n % 2 ? v[(n - 1) / 2] : v[n / 2 - 1].plus(v[n / 2]).div(2)).toString();
  };

  it("for values closer than a double can resolve", () => {
    const near = ["1.00000000000000000003", "1.00000000000000000001", "1.00000000000000000002", "0.99999999999999999999", "1"];
    expect(median(near)!.toString()).toBe(exact(near));
    expect(median(near)!.toString()).toBe("1.00000000000000000001");
    const even = [...near, "1.000000000000000000015"];
    expect(median(even)!.toString()).toBe(exact(even));
  });

  it("over many pseudo-random lists with long decimals, negatives and duplicates", () => {
    let seed = 11;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let k = 0; k < 300; k++) {
      const n = 1 + Math.floor(rnd() * 40);
      const values = Array.from({ length: n }, () => {
        const whole = Math.floor(rnd() * 5) - 2;
        const frac = String(Math.floor(rnd() * 1e9)).padStart(9, "0") + String(Math.floor(rnd() * 1e9)).padStart(9, "0") + String(Math.floor(rnd() * 3));
        return rnd() < 0.2 ? "0.5" : `${whole}.${frac}`;
      });
      expect(median(values)!.toString()).toBe(exact(values));
    }
  });
});
