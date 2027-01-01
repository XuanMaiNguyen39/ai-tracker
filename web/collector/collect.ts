// Collects new documents and saves them for the research agents. The owner runs it: npm run collect
//   npm run collect -- plan               show what would be read and what is refused, without going online
//   npm run collect                       read the Open and the cleared sources for this month
//   npm run collect -- only <source>      read one source again, such as hiring-lab
//   npm run collect -- link <address>     read one page from a cleared source
// Add --local to use a database on this Mac (npm run db:local -- trial) instead of the online one.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { connect } from "../db/connect.ts";
import { migrate, type Db } from "../db/migrate.ts";
import { ADAPTERS, onePage, type Found } from "./adapters.ts";
import { mayRead, type Answer, type Situation, type Source } from "./policy.ts";
import { ADDRESSES, syncRegister } from "./register.ts";
import { reader, Refused, type Options } from "./request.ts";

export type Kind = "automatic" | "one_click";
export type Setup = Pick<Options, "net" | "wait"> & { today: string; contact?: string; /** Where texts are kept, outside Git. */ folder: string; say?: (line: string) => void };

const LANE = { automatic: "open", one_click: "ask_first" } as const;
const CAP_CENTS = { automatic: 2500, one_click: 400 };
const PAUSE: Record<string, number> = { arxiv: 3_100, "sec-edgar": 200, "hacker-news": 100 };
const KEEP_DAYS = 365;

const FIELDS = `id, name, publisher, lane, clearance, cleared_by, cleared_on::text, basis, terms_checked::text, switched_on, stopped_on::text, allowed_hosts, storage_rule, route, feed_only, adapter, contact_required, found_by, terms_changed_on::text, permission_by`;

/** Reads the source afresh each time, so withdrawing clearance takes effect at once. */
async function ask(db: Db, id: string, address: string, today: string): Promise<Answer> {
  const { rows: [source] } = await db.query<Source>(`select ${FIELDS} from tracker.source where id = $1`, [id]);
  if (!source) return { ok: false, why: "The source is not in the register" };
  const { rows: listed } = await db.query<{ url: string }>("select url from tracker.source where lane = 'person_only'");
  const { rows: [paused] } = await db.query<{ value: unknown }>("select value from tracker.setting where name = 'auto_add_paused'");
  const now: Situation = { today, personOnlyHosts: listed.map((row) => new URL(row.url).hostname), feeds: ADDRESSES[id] ?? [], autoAddPaused: paused?.value !== false };
  return mayRead(source, address, now);
}

const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);

async function startRun(db: Db, kind: Kind, month: string, today: string): Promise<string> {
  // The name is made from the month, so starting twice carries on with the same run.
  await db.query("insert into tracker.run (kind, covers_month, started_on, cap_cents, step) values ($1, $2, $3, $4, 'Collecting') on conflict (id) do nothing", [kind, month, today, CAP_CENTS[kind]]);
  const { rows } = await db.query<{ id: string }>("select id from tracker.run where kind = $1 and covers_month = $2", [kind, month]);
  return rows[0]!.id;
}

/** Where a document's text would be: one place if it may be kept, another if it is only borrowed. */
export const places = (source: string, run: string, fingerprint: string) => ({ lasting: `documents/${source}/${fingerprint}.txt`, borrowed: `working/${run.replace(":", "-")}/${fingerprint}.txt` });

/** Saves documents not seen before. The text goes to a file on this Mac, because the database holds only where it is. */
async function save(db: Db, run: string, source: Source, found: Found[], { folder, today }: Setup): Promise<number> {
  let added = 0;
  for (const doc of found) {
    const fingerprint = createHash("sha256").update(JSON.stringify([doc.url, doc.title, doc.text])).digest("hex");
    const lasting = source.storage_rule === "may_store_text" && doc.text !== "";
    // A text we may not keep waits in "working" for the agents. tidy() removes it after 7 days at the latest.
    const place = places(source.id, run, fingerprint)[lasting ? "lasting" : "borrowed"];
    if (doc.text) {
      mkdirSync(new URL(".", new URL(place, folder)), { recursive: true });
      writeFileSync(new URL(place, folder), doc.text);
    }
    const { rows } = await db.query(
      `insert into tracker.document (source_id, run_id, title, url, published, fingerprint, stored_copy, expires_at)
       select $1, $2, $3, $4, $5::date, $6, $7::text, case when $7::text is null then null else now() + interval '${KEEP_DAYS} days' end
       where ($8 and $1 <> 'sec-edgar') or not exists (select from tracker.document where source_id = $1 and url = $4) -- a headline whose points changed is not new, and a filing never changes
       on conflict (source_id, fingerprint) do nothing returning id`,
      [source.id, run, doc.title.slice(0, 500), doc.url, doc.published && doc.published <= today ? doc.published : null, fingerprint, lasting ? place : null, doc.text !== ""],
    );
    added += rows.length;
  }
  return added;
}

/** Removes texts that have passed their time: borrowed ones after 7 days, lasting ones after a year. Touches nothing else. */
export function tidy(folder: string): void {
  for (const [name, days] of [["working", 7], ["documents", KEEP_DAYS]] as const) {
    const top = fileURLToPath(new URL(name, folder));
    if (!existsSync(top)) continue;
    for (const file of readdirSync(top, { recursive: true, encoding: "utf8" })) {
      const path = join(top, file);
      if (file.endsWith(".txt") && statSync(path).mtimeMs < Date.now() - days * 86_400_000) rmSync(path);
    }
  }
}

const record = (db: Db, run: string, source: string, result: string, reason: string | null, found = 0, added = 0) =>
  db.query(
    `insert into tracker.collection (run_id, source_id, result, reason, found, added) values ($1, $2, $3, $4, $5, $6)
     on conflict (run_id, source_id) do update set result = excluded.result, reason = excluded.reason, added = collection.added + excluded.added, found = greatest(collection.found, excluded.found, collection.added + excluded.added), finished_at = now()
     where collection.result <> 'read' or excluded.result = 'read'`,
    [run, source, result, reason, found, added],
  );

export type Line = { source: string; name: string; result: "read" | "missed" | "refused"; reason: string | null; found: number; added: number };

export type Turns = Db & { /** Several steps, all or nothing, with nobody else's in between. */ atomic: <T>(job: (db: Db) => Promise<T>) => Promise<T> };

/** Work goes on side by side, but the database connection takes one question at a time. */
export function inTurn(db: Db): Turns {
  let last: Promise<unknown> = Promise.resolve();
  const queue = <T>(job: () => Promise<T>): Promise<T> => {
    const mine = last.then(job);
    last = mine.catch(() => {});
    return mine;
  };
  return {
    query: (sql, values) => queue(() => db.query(sql, values)) as any,
    exec: (sql) => queue(() => db.exec(sql)),
    atomic: (job) => queue(async () => {
      await db.exec("begin");
      try {
        const result = await job(db);
        await db.exec("commit");
        return result;
      } catch (error) {
        await db.exec("rollback").catch(() => {}); // the first error is the one worth telling
        throw error;
      }
    }),
  };
}

export async function collect(connection: Db, kind: Kind, month: string, setup: Setup, only?: string): Promise<{ run: string; lines: Line[] }> {
  const db = inTurn(connection);
  const run = await startRun(db, kind, month, setup.today);
  const { rows: sources } = await db.query<Source>(`select ${FIELDS} from tracker.source where lane = $1 and adapter is not null and ($2::text is null or id = $2) order by id`, [LANE[kind], only ?? null]);
  // Different publishers are read side by side; one publisher only ever gets one request at a time.
  const lines = await Promise.all(sources.map(async (source): Promise<Line> => {
    const line = (result: Line["result"], reason: string | null, found = 0, added = 0): Line => ({ source: source.id, name: source.name, result, reason, found, added });
    if (source.contact_required && !setup.contact) return line("refused", "It asks for a contact address, and none was given");
    const get = reader({ gate: (address) => ask(db, source.id, address, setup.today), pause: PAUSE[source.id] ?? 1_000, contact: source.contact_required ? setup.contact : undefined, net: setup.net, wait: setup.wait });
    try {
      const adapter = ADAPTERS[source.adapter!];
      if (!adapter) throw new Error(`There is no reader called ${source.adapter}`);
      let note: string | null = null;
      const found = await adapter({ source, from: month, to: lastDay(month), get, note: (words) => { note = words.slice(0, 300); } });
      return line("read", note, found.length, await save(db, run, source, found, setup));
    } catch (error) {
      return line(error instanceof Refused ? "refused" : "missed", (error as Error).message.slice(0, 300));
    }
  }));
  for (const l of lines) await record(db, run, l.source, l.result, l.reason, l.found, l.added);
  const missed = lines.filter((l) => l.result === "missed").length;
  const failed = lines.length > 0 && missed * 2 > lines.length;
  await db.query("update tracker.run set state = $2, step = $3 where id = $1", [run, failed ? "failed" : "waiting", failed ? "More than half the sources were missed" : "Collected. Waiting for the research agents"]);
  return { run, lines };
}

/** One page the owner picked from a cleared source. */
export async function collectLink(db: Db, address: string, setup: Setup): Promise<Line> {
  const host = URL.canParse(address) ? new URL(address).hostname : "";
  const { rows: [source] } = await db.query<Source>(`select ${FIELDS} from tracker.source where $1 = any(allowed_hosts) and route = 'single_page' order by id limit 1`, [host]);
  if (!source) throw new Refused("This address is not on a source you have cleared for single pages");
  const get = reader({ gate: (url) => ask(db, source.id, url, setup.today), pause: 1_000, net: setup.net, wait: setup.wait });
  const run = await startRun(db, "one_click", `${setup.today.slice(0, 7)}-01`, setup.today);
  const added = await save(db, run, source, [await onePage(get, address)], setup);
  return { source: source.id, name: source.name, result: "read", reason: null, found: 1, added };
}

/** What a run would do, without going online. */
export async function plan(db: Db, today: string): Promise<{ name: string; lane: string; answer: string }[]> {
  const { rows } = await db.query<Source & { url: string }>(`select ${FIELDS}, url from tracker.source order by lane, id`);
  const lines = [];
  for (const source of rows) {
    const first = ADDRESSES[source.id]?.[0] ?? (source.allowed_hosts[0] ? `https://${source.allowed_hosts[0]}/` : source.url);
    const answer = await ask(db, source.id, first, today);
    lines.push({ name: source.name, lane: source.lane ?? "none", answer: !answer.ok ? `No: ${answer.why}` : source.adapter ? "Yes" : "Only pages you pick" });
  }
  return lines;
}

/** Lends a role to this login for one job, then takes it back. */
export async function withRole<T>(db: Db, role: "owner" | "pipeline", job: () => Promise<T>): Promise<T> {
  await db.exec(`grant ${role} to current_user; set role ${role}`);
  try {
    return await job();
  } finally {
    await db.exec(`reset role; revoke ${role} from current_user`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const isMonth = (word: string) => /^20\d\d-(0[1-9]|1[0-2])$/.test(word);
  const words = process.argv.slice(2).filter((word) => word !== "--local" && !isMonth(word));
  const local = process.argv.includes("--local");
  const folder = new URL("../../private/", import.meta.url).href;
  try {
    const store = fileURLToPath(new URL("../.local/trial", import.meta.url));
    if (local && !existsSync(store)) throw new Error("Make the local database first: npm run db:local -- trial");
    if (!local && !process.env.DATABASE_URL) throw new Error("The online database is not linked on this Mac. Add --local to use the one here");
    const contactFile = new URL("contact.txt", folder);
    let contact = existsSync(contactFile) ? readFileSync(contactFile, "utf8").trim() : "";
    if (!contact && words.length === 0 && process.stdin.isTTY) {
      const lines = createInterface({ input: process.stdin, output: process.stdout });
      contact = (await lines.question("The SEC asks for a contact email with every request. Type the project's address, or press Return to skip the SEC: ")).trim();
      lines.close();
      if (contact && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) throw new Error("That does not look like an email address");
      if (contact) writeFileSync(contactFile, contact);
    }
    // The register decides nothing new here: it only copies the owner's recorded decisions into the database.
    const { db, close } = await connect(local ? undefined : process.env.DATABASE_URL, local ? store : undefined);
    try {
      await migrate(db);
      await withRole(db, "owner", () => syncRegister(db));
      // A month past its closing time is closed before the next one begins.
      await withRole(db, "owner", () => db.query("select desk.close_what_is_due()"));
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date());
      const last = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
      const month = process.argv.slice(2).find(isMonth) ?? today.slice(0, 7);
      if (![today.slice(0, 7), last].includes(month)) throw new Error(`Only this month or ${last} can be collected`);
      if ((await db.query("select from tracker.run where covers_month = $1 and kind in ('automatic', 'one_click') and state = 'finished'", [`${month}-01`])).rows.length) throw new Error(`${month} is finished, so nothing can be added to it`);
      tidy(folder);
      const setup: Setup = { today, contact: contact || undefined, folder };
      if (words[0] === "plan") console.table(await plan(db, today));
      else if (words[0] === "link") console.table([await withRole(db, "pipeline", () => collectLink(db, words[1] ?? "", setup))]);
      else if (words.length && !(words[0] === "only" && words[1])) throw new Error(`"${words[0]}" is not something this command can do`);
      else {
        if (words[1] && !(await db.query("select from tracker.source where id = $1 and adapter is not null", [words[1]])).rows.length) throw new Error(`There is no source called ${words[1]} to read`);
        for (const kind of ["automatic", "one_click"] as const) {
          if (words[1] && !(await db.query("select from tracker.source where id = $1 and lane = $2 and adapter is not null", [words[1], LANE[kind]])).rows.length) continue;
          console.log(kind === "automatic" ? "Reading the open sources. This takes a few minutes" : "Reading the sources you cleared");
          const { lines } = await withRole(db, "pipeline", () => collect(db, kind, `${month}-01`, setup, words[1]));
          console.table(lines.map(({ name, result, found, added, reason }) => ({ name, result, found, new: added, reason: reason ?? "" })));
        }
        console.log("Done. Tell Claude the collection has finished.");
      }
    } finally {
      await close();
    }
  } catch (error) {
    console.error(`Stopped: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
