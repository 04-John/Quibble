import { readFileSync } from "node:fs";
import { join } from "node:path";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { tokenCards } from "@/components/pretrade-data";
import { TokenPicker } from "@/components/TokenPicker";
import { IndexResponse } from "@/types/api";

// Development only: 11 Pick a token against lane A's saved index response (tests/fixtures/api/index-all-7d.json),
// for checking the screen when the database is out of reach. 404 in production.
export default function CheckPickPreview() {
  if (process.env.NODE_ENV === "production") notFound();
  const file = join(process.cwd(), "tests/fixtures/api/index-all-7d.json");
  const index = IndexResponse.parse((JSON.parse(readFileSync(file, "utf8")) as { body: unknown }).body);
  return (
    <AppShell>
      <TokenPicker cards={tokenCards(index.tokens)} />
    </AppShell>
  );
}
