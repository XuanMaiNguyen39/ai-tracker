// Puts a month's new developments on the pages. The words are in private/online/<month>.json, which never leaves this Mac except into the private database.
//   npm run month -- 2026-12 check    the checker reads every new sentence against its evidence. This spends Console credit, about a cent for each development
//   npm run month -- 2026-12 ideas    bring new signals into the month's ideas and choose the best guesses again, from private/online/2026-12.ideas.json
//   npm run month -- 2026-12 options  the ideas a visitor chooses from and their briefs, from private/online/2026-12.options.json. Run it again when more briefs are ready
//   npm run month -- 2026-12 themes   new words for the theme pages, from private/online/theme-pages.json, and corrected facts from theme-fixes.json
//   npm run month -- 2026-12 correct  correct records already on the pages, from private/online/corrections.json. Run each file once
//   npm run month -- 2026-12 add      put them on the pages, all at once. It refuses any sentence the checker has not passed
import { correct, type Corrections } from "../db/corrections.ts";
import { addCases, type CaseFile, type Fix } from "../db/themes.ts";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { claude } from "../agents/claude.ts";
import { claims, type Evidence } from "../agents/jobs.ts";
import { Purse, run, settings, sideBySide, type Platform } from "../agents/session.ts";
import { withRole } from "../collector/collect.ts";
import { connect } from "../db/connect.ts";
import type { Db } from "../db/migrate.ts";
import { add } from "../db/fill.ts";
import { addIdeas, type NewIdeas } from "../db/ideas.ts";
import { addOptions, type OptionFile } from "../db/options.ts";
import { addMonth, sentences, type NewMonth, type Passed } from "../db/month.ts";
import { allowance } from "./research.ts";

/** Returns what has passed, old and new, and why the rest did not. Every session is in the month's spending record. */
export async function checkMonth(db: Db, given: NewMonth, passed: Passed, platform: Platform, mostCents: number): Promise<{ passed: Passed; refused: string[]; cents: number }> {
  const { rows: [book] } = await db.query<{ id: string }>("select id from tracker.run where covers_month = $1 and kind = 'automatic'", [given.month]);
  if (!book) throw new Error("This month has no research run");
  const { limit_cents, model } = settings().verifier;
  const purse = new Purse(Math.min(mostCents, await allowance(db, [book.id])));
  const done: Passed = structuredClone(passed), refused: string[] = [];
  const noted: Platform = { ...platform, start: async (job, limit) => {
    const session = await platform.start(job, limit);
    await db.query("insert into tracker.agent_session (id, run_id, agent, version, model) values ($1, $2, $3, $4, $5)", [session.id, book.id, job.agent, session.version, model]);
    return session;
  } };
  await sideBySide(given.signals, 3, async (s) => {
    const list = sentences(s).filter((w) => !done[s.item]?.includes(w));
    if (!list.length) return;
    const { rows } = await db.query<Evidence>(
      `select distinct on (e.id) e.id, e.finding, e.figure, e.unit, e.sample, e.period, e.kind::text, e.direction, e.published::text, s.publisher as source, e.supporting_passage as passage
       from tracker.evidence e join tracker.source s on s.id = e.source_id where e.item_id = $1 and e.check_result = 'passed' and s.lane <> 'person_only' order by e.id, e.revision desc`, [s.item]);
    const outcome = await purse.use(limit_cents, () => run(noted, claims(list, rows), { limitCents: limit_cents }));
    if (!outcome) return void refused.push(`${s.name}: the spending limit was reached`);
    await db.query("update tracker.agent_session set cost_cents = $2, stop_reason = $3, finished_at = now() where id = $1", [outcome.session, outcome.cents, outcome.state]);
    if (!outcome.value) return void refused.push(`${s.name}: the checker did not finish`);
    for (const c of outcome.value.claims) {
      if (c.verdict === "supported") (done[s.item] ??= []).push(list[c.sentence - 1]!);
      else refused.push(`${s.name}: "${list[c.sentence - 1]}" ${c.reason}`);
    }
  });
  return { passed: done, refused, cents: purse.spent };
}

/** Runs one job on the records, all at once or not at all. */
async function together<T>(db: Db, work: () => Promise<T>): Promise<T> {
  await db.exec("begin; set local search_path = tracker");
  try { const done = await work(); await db.exec("commit"); return done; } catch (error) { await db.exec("rollback"); throw error; }
}

/** A day has one record of the owner's own work, so a second job that day joins it. */
async function ownRun(db: Db, month: string, today: string, step: string): Promise<string> {
  const { rows: [same] } = await db.query<{ id: string }>("select id from run where kind = 'owner' and covers_month = $1 and started_on = $2", [month, today]);
  return same?.id ?? (await add(db, "run", { kind: "owner", covers_month: month, started_on: today, cap_cents: 0, state: "finished", step }));
}

/** Adds ideas to a month whose signals are already on the pages. */
export const moreIdeas = (db: Db, month: string, ideas: NewIdeas, today: string) => together(db, async () => addIdeas(db, month, await ownRun(db, month, today, "Ideas compared with new signals"), today, ideas));

/** Stores the ideas a visitor chooses from. */
export const newOptions = (db: Db, month: string, file: OptionFile) => together(db, () => addOptions(db, month, file));

/** Corrects records already on the pages, and keeps the old ones. */
export const corrected = (db: Db, month: string, given: Corrections, today: string) => together(db, async () => correct(db, month, await ownRun(db, month, today, "Records corrected"), today, given));

/** Puts new words on the theme pages. The latest words show, and the earlier ones are kept. */
export const newCases = (db: Db, file: CaseFile, fixes: Fix[], today: string) => together(db, async () => { await addCases(db, today, file, fixes); });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const [month, what] = process.argv.slice(2);
    if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month ?? "") || !["check", "add", "ideas", "options", "themes", "correct"].includes(what ?? "")) throw new Error("Give a month and what to do, like: 2026-12 check");
    if (!process.env.DATABASE_URL) throw new Error("The online database is not linked on this Mac");
    const file = (name: string) => new URL(`../../private/online/${name}.json`, import.meta.url);
    const load = (name: string) => JSON.parse(readFileSync(file(name), "utf8"));
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date());
    const given: NewMonth = load(month!), passed: Passed = existsSync(file(`${month}.passed`)) ? load(`${month}.passed`) : {};
    const { db, close } = await connect(process.env.DATABASE_URL);
    try {
      if (what === "check") {
        const platform = await claude();
        const r = await withRole(db, "pipeline", () => checkMonth(db, given, passed, platform, 200));
        writeFileSync(file(`${month}.passed`), JSON.stringify(r.passed, null, 1));
        console.log(`${r.refused.length ? `Not passed:\n- ${r.refused.join("\n- ")}` : "Every sentence passed."}\nCost $${(r.cents / 100).toFixed(2)}`);
      } else if (what === "ideas") {
        await withRole(db, "pipeline", () => moreIdeas(db, `${month}-01`, load(`${month}.ideas`), today));
        console.log("Done. The ideas were compared again");
      } else if (what === "options") {
        const r = await withRole(db, "pipeline", () => newOptions(db, `${month}-01`, load(`${month}.options`)));
        console.log(`Done. ${r.ideas} ideas to choose from, and ${r.briefs} of them have their brief`);
      } else if (what === "themes") {
        await withRole(db, "owner", () => newCases(db, load("theme-pages"), load("theme-fixes"), today));
        console.log("Done. The theme pages have their new words");
      } else if (what === "correct") {
        await withRole(db, "pipeline", () => corrected(db, `${month}-01`, load("corrections"), today));
        console.log("Done. The records are corrected");
      } else {
        const r = await withRole(db, "pipeline", () => addMonth(db, given, passed, today));
        console.log(`Done. ${r.signals} signals are on the pages, and ${r.listed} of them came off the desk with corrected words`);
      }
    } finally {
      await close();
    }
  } catch (error) {
    console.error(`Stopped: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
