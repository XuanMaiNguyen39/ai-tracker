// The site's only way to the records. Pages read as the "reader" role, which can open the pilot views and nothing else.
// The owner's desk uses the "desk" role, which also opens the desk's views and calls its few functions. The Signals page uses it for the saved list.
// Online it uses DATABASE_URL. On this Mac, TRACKER_FOLDER names a database made by: npm run db:local, and wins if both are set

export type Query = <Row = Record<string, any>>(sql: string, values?: unknown[]) => Promise<Row[]>;
type Steps<T> = (query: Query) => Promise<T>;
type Ask = <T>(role: "reader" | "desk", steps: Steps<T>) => Promise<T>;

export class NotConnected extends Error {}

async function open(): Promise<Ask> {
  const { DATABASE_URL: address, TRACKER_FOLDER: folder } = process.env;
  if (folder) {
    const { PGlite } = await import("@electric-sql/pglite");
    const lite = new PGlite(folder);
    return (role, steps) =>
      lite.transaction(async (tx) => {
        await tx.exec(role === "desk" ? "set local role desk" : "set local role reader; set transaction read only");
        return steps(async (sql, values) => (await tx.query(sql, values as any[])).rows as any[]);
      });
  }
  if (address) {
    const { default: pg } = await import("pg");
    const pool = new pg.Pool({ connectionString: address, max: 5 });
    pool.on("error", () => {}); // an idle connection that drops is replaced on the next read
    return async (role, steps) => {
      const client = await pool.connect();
      try {
        // "local" lasts for this transaction only, so it also holds on a shared (pooled) connection.
        await client.query(role === "desk" ? "begin; set local role desk" : "begin isolation level repeatable read read only; set local role reader");
        const result = await steps(async (sql, values) => (await client.query(sql, values as any[])).rows);
        await client.query("commit");
        client.release();
        return result;
      } catch (error) {
        client.release(true); // closes the connection, so nothing half-finished is reused
        throw error;
      }
    };
  }
  throw new NotConnected("No database is connected yet");
}

// Kept on globalThis so a code change in development does not open the same database twice.
const kept = globalThis as { trackerRead?: Promise<Ask> };

async function ask<T>(role: "reader" | "desk", steps: Steps<T>): Promise<T> {
  kept.trackerRead ??= open();
  try {
    return await (await kept.trackerRead)(role, steps);
  } catch (error) {
    if (error instanceof NotConnected) kept.trackerRead = undefined;
    throw error;
  }
}

/** Every read for one page, in one read-only transaction, so the page shows one moment. */
export const read = <T>(steps: Steps<T>) => ask("reader", steps);
/** For the owner's desk only. Call requireOwner() first. */
export const atDesk = <T>(steps: Steps<T>) => ask("desk", steps);
