import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { connect } from "./client";

export async function runMigrations(url: string) {
  // One connection, because the advisory lock belongs to it.
  const { pool, db } = connect(url, 1);
  try {
    // Two deployments can start together. The second one waits here.
    await db.execute(sql`select pg_advisory_lock(727001)`);
    await migrate(db, { migrationsFolder: "migrations" });
  } finally {
    await pool.end();
  }
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  await runMigrations(url);
  console.log("Database is up to date");
}
