// Applies the numbered files in db/migrations, in order, each one once and all or nothing.
// Used by the tests on a throwaway database. For Neon: DATABASE_URL=... npm run db:migrate
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type Db = {
  query: <Row = Record<string, any>>(sql: string, values?: unknown[]) => Promise<{ rows: Row[] }>;
  /** Several statements at once, without values. */
  exec: (sql: string) => Promise<unknown>;
};

const FOLDER = new URL("./migrations/", import.meta.url);

export async function migrate(db: Db): Promise<string[]> {
  await db.exec("create table if not exists public.migration (name text primary key, applied_at timestamptz not null default now())");
  const { rows } = await db.query<{ name: string }>("select name from public.migration");
  const done = new Set(rows.map((row) => row.name));
  const todo = readdirSync(FOLDER).filter((name) => name.endsWith(".sql") && !done.has(name)).sort();
  for (const name of todo) {
    await db.exec("begin");
    try {
      // Everything but the roles belongs to the migrator role, not to whoever ran this.
      if (!name.endsWith("_roles.sql")) await db.exec("set local role migrator");
      await db.exec(readFileSync(new URL(name, FOLDER), "utf8"));
      await db.exec("reset role; reset search_path");
      await db.query("insert into public.migration (name) values ($1)", [name]);
      await db.exec("commit");
    } catch (error) {
      await db.exec("rollback");
      throw new Error(`${name}: ${(error as Error).message}`, { cause: error });
    }
  }
  return todo;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { connect } = await import("./connect.ts");
  const { db, close } = await connect(process.env.DATABASE_URL);
  console.log("Applied:", (await migrate(db)).join(", ") || "nothing new");
  await close();
}
