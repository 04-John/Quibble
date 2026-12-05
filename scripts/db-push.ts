// Apply the SQL migrations in drizzle/ to DATABASE_URL (npm run db:push).
// Schema changes: edit src/data/schema.ts, run `npm run db:generate`, commit the
// new migration, then run this.
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { closeDb, db } from "../src/data/db";

async function main() {
  await migrate(db(), { migrationsFolder: "drizzle" });
  const tables = await db().execute<{ table_name: string }>(
    "select table_name from information_schema.tables where table_schema = 'public' order by 1",
  );
  console.log(`migrations applied; tables: ${tables.map((r) => r.table_name).join(", ")}`);
  await closeDb();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
