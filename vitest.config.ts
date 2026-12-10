import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // CPU-heavy suites (decoding saved accounts, the hand-check, randomized equivalence checks) pass
    // in about 5 s on CI but can take 20 times that on a loaded development machine (load 16 on 8 cores, 10 Dec).
    testTimeout: 180_000,
  },
});
