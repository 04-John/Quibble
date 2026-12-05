import { defineConfig } from "drizzle-kit";

// Run with the environment loaded:
//   node --env-file=.env.local node_modules/drizzle-kit/bin.cjs push
// drizzle-kit's schema introspection hangs behind Neon's PgBouncer pooler, so it
// connects to the direct endpoint (the same host without "-pooler"). The app
// itself keeps using the pooled DATABASE_URL.
const url = (process.env.DATABASE_URL ?? "").replace("-pooler.", ".");

export default defineConfig({
  schema: "./src/data/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url },
});
