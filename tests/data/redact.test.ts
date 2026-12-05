import { describe, expect, it } from "vitest";
import { makeRedactor } from "@/lib/redact";

describe("redact", () => {
  const env = {
    DATABASE_URL: "postgresql://appuser:s3cretpassw0rd@ep-test-endpoint-abc123-pooler.c-8.us-east-2.aws.neon.tech/neondb?sslmode=require",
    COINGECKO_API_KEY: "CG-testkeytestkeytestkey",
    COLLECT_SECRET: "f".repeat(96),
  };
  const r = makeRedactor(env);

  it("hides the URL, host, endpoint id, user and password", () => {
    const line = `write CONNECTION_CLOSED ep-test-endpoint-abc123-pooler.c-8.us-east-2.aws.neon.tech:5432 user appuser pw s3cretpassw0rd ${env.DATABASE_URL} direct ep-test-endpoint-abc123.c-8.us-east-2.aws.neon.tech`;
    const out = r(line);
    for (const bad of ["ep-test-endpoint-abc123", "neon.tech", "appuser", "s3cretpassw0rd", "postgresql://appuser"]) expect(out).not.toContain(bad);
    expect(out).toContain("CONNECTION_CLOSED");
  });

  it("hides API keys and the collect secret", () => {
    expect(r(`key ${env.COINGECKO_API_KEY} secret ${env.COLLECT_SECRET}`)).toBe("key [redacted] secret [redacted]");
  });

  it("hides any other connection string", () => {
    expect(r("postgres://x:y@other.host/db failed")).toBe("postgresql://[redacted] failed");
  });
});
