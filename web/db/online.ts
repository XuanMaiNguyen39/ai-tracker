// Fills a new, empty Neon database with the private trial records and connects the locked website to it: npm run db:online
// The owner runs this. It uses the address `neon init` saved in .env.local, or asks for it with typing hidden. It never prints it.
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { connect } from "./connect.ts";
import { migrate, type Db } from "./migrate.ts";
import { syncRegister } from "../collector/register.ts";
import { addMoves, type NewMove } from "./radar.ts";
import { addRadar, loadTrial, type TrialRadar, type TrialSet } from "./trial.ts";

/** Splits Neon's address into the one for setting up and the one the website will use. */
export function addresses(given: string, password: string): { setup: string; website: string } {
  // Neon can offer the address inside a command: psql 'postgresql://...'
  const found = given.match(/postgres(?:ql)?:\/\/[^\s'"]+/)?.[0];
  const url = found && URL.canParse(found) ? new URL(found) : null;
  if (!url || !url.hostname.endsWith(".neon.tech") || !url.password || url.password.includes("*")) {
    throw new Error("That is not a full Neon address. In Neon, press Connect, then use its copy button, and try again.");
  }
  const [first, ...rest] = url.hostname.split(".");
  const direct = first!.replace(/-pooler$/, "");
  url.search = "?sslmode=verify-full";
  url.hostname = [direct, ...rest].join(".");
  const setup = url.href;
  url.hostname = [`${direct}-pooler`, ...rest].join(".");
  url.username = "website";
  url.password = password;
  return { setup, website: url.href };
}

/** Builds the tables, loads the records if there are none, and gives the website a login that can read the pages' views and record the owner's decisions, and nothing else. */
export async function prepare(db: Db, password: string, load: (db: Db) => Promise<void>): Promise<void> {
  if (!/^[\w-]{32,}$/.test(password)) throw new Error("The website's password must be long and plain");
  await migrate(db);
  const { rows } = await db.query<{ n: number }>("select count(*)::int as n from tracker.source");
  if (rows[0]!.n === 0) {
    // Only the owner may add sources, and the owner is the one running this. The right is held for the load and then given back.
    await db.exec("grant owner to current_user");
    try {
      await load(db);
    } finally {
      await db.exec("revoke owner from current_user");
    }
  }
  const { rows: login } = await db.query("select from pg_roles where rolname = 'website'");
  await db.exec(`${login.length ? "alter" : "create"} role website login noinherit password '${password}'; grant reader, desk to website`);
}

/** Adds On My Radar to a database that is already online. Nothing is deleted, and the website keeps its password. */
export async function update(db: Db, set: TrialSet & { radar: TrialRadar }, again: string[], reason: string): Promise<{ applied: string[]; rejected: number }> {
  const applied = await migrate(db);
  await db.exec("grant owner to current_user");
  try {
    const { rejected } = await addRadar(db, set, again, reason);
    await syncRegister(db);
    return { applied, rejected };
  } finally {
    await db.exec("revoke owner from current_user");
    await db.exec("grant reader, desk to website");
  }
}

/** Brings the tables up to date and adds market moves. Nothing else is touched. */
export async function addNewMoves(db: Db, moves: NewMove[]): Promise<{ applied: string[]; added: number }> {
  const applied = await migrate(db);
  await db.exec("grant owner to current_user");
  try {
    return { applied, added: await addMoves(db, moves) };
  } finally {
    await db.exec("revoke owner from current_user");
  }
}

async function askHidden(question: string): Promise<string> {
  if (!process.stdin.isTTY) throw new Error("Run this yourself in a Terminal window, so the address stays with you.");
  process.stdout.write(question);
  execFileSync("stty", ["-echo"], { stdio: "inherit" });
  const lines = createInterface({ input: process.stdin, output: new Writable({ write: (_text, _kind, next) => next() }), terminal: false });
  try {
    return await lines.question("");
  } finally {
    lines.close();
    execFileSync("stty", ["echo"], { stdio: "inherit" });
    console.log();
  }
}

/** The records cleared for the website, from private/online. */
const cleared = (name: string) => JSON.parse(readFileSync(new URL(`../../private/online/${name}.json`, import.meta.url), "utf8"));

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === "update") {
  // npm run db:online -- update: the database must already hold the first version
  try {
    if (!process.env.DATABASE_URL) throw new Error("No database address is set");
    const { db, close } = await connect(addresses(process.env.DATABASE_URL, "unused").setup);
    try {
      const [trial, radar, ratings, ideas, skills, pages] = ["trial", "radar", "ratings", "ideas", "skills", "themes"].map(cleared);
      const { applied, rejected } = await update(db, { trial, radar, ratings, ideas, skills, pages }, ["support"], "This publisher allows exact quotes only");
      console.log(`Done. ${applied.length} database steps applied, and ${rejected} older records hidden`);
    } finally {
      await close();
    }
  } catch (error) {
    console.error(`Stopped: ${(error as Error).message}`);
    process.exitCode = 1;
  }
} else if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === "moves") {
  // npm run db:online -- moves: runs the database steps that are new, then adds the market moves that are not there yet
  try {
    if (!process.env.DATABASE_URL) throw new Error("No database address is set");
    const { db, close } = await connect(addresses(process.env.DATABASE_URL, "unused").setup);
    try {
      const { applied, added } = await addNewMoves(db, cleared("moves"));
      console.log(`Done. ${applied.length} database steps applied, and ${added} market moves added`);
    } finally {
      await close();
    }
  } catch (error) {
    console.error(`Stopped: ${(error as Error).message}`);
    process.exitCode = 1;
  }
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const password = randomBytes(32).toString("base64url");
    const trial = JSON.parse(readFileSync(new URL("../../private/online/trial.json", import.meta.url), "utf8"));
    const { setup, website } = addresses(process.env.DATABASE_URL || (await askHidden("Paste the Neon address and press Return (it stays invisible): ")), password);

    console.log("1 of 3: building the tables and adding the trial records");
    const online = await connect(setup);
    await prepare(online.db, password, (db) => loadTrial(db, trial)).finally(online.close);

    console.log("2 of 3: checking that the website's own login can read the pages and nothing else");
    const site = await connect(website);
    try {
      await site.db.exec("begin; set local role reader");
      const { rows } = await site.db.query("select count(*)::int as n from pilot.items");
      console.log(`   It can see ${rows[0]!.n} developments`);
      const refused = await site.db.query("select from tracker.reading_note").then(() => false, () => true);
      if (!refused) throw new Error("The website's login can read private notes, so nothing was connected");
    } finally {
      await site.close();
    }

    console.log("3 of 3: saving the website's address in Vercel, as a secret");
    const saved = spawnSync("npx", ["--yes", "vercel@69.11.0", "env", "add", "DATABASE_URL", "--environment", "production", "--project", "ai-tracker", "--sensitive", "--force", "--confirm-name", "DATABASE_URL", "--yes"],
      { input: website, stdio: ["pipe", "ignore", "ignore"], env: { ...process.env, VERCEL_TELEMETRY_DISABLED: "1" } });
    if (saved.status !== 0) throw new Error("Vercel did not accept the setting. Everything before this step is done, so it is safe to run this again.");
    console.log("Done. Tell Claude it is connected.");
  } catch (error) {
    console.error(`Stopped: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
