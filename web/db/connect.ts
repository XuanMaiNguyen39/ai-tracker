// A connection for scripts and tests. With no address it starts a throwaway Postgres inside this process.
import type { Db } from "./migrate.ts";

export async function connect(address?: string): Promise<{ db: Db; close: () => Promise<void> }> {
  if (!address) {
    const { PGlite } = await import("@electric-sql/pglite");
    const lite = new PGlite();
    return { db: { query: (sql, values) => lite.query(sql, values as any[]) as any, exec: (sql) => lite.exec(sql) }, close: () => lite.close() };
  }
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: address });
  await client.connect();
  return { db: { query: (sql, values) => client.query(sql, values as any[]) as any, exec: (sql) => client.query(sql) }, close: () => client.end() };
}
