import { readFileSync } from "node:fs";
import { join } from "node:path";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { ExecutionIndex } from "@/components/ExecutionIndex";
import { IndexResponse } from "@/types/api";

// Development only: 10 Execution index against lane A's saved index response
// (tests/fixtures/api/index-all-7d.json), for checking the screen when the database is out of reach.
// 404 in production.
export default function IndexPreview() {
  if (process.env.NODE_ENV === "production") notFound();
  const file = join(process.cwd(), "tests/fixtures/api/index-all-7d.json");
  const index = IndexResponse.parse((JSON.parse(readFileSync(file, "utf8")) as { body: unknown }).body);
  return (
    <AppShell>
      <ExecutionIndex index={index} />
    </AppShell>
  );
}
