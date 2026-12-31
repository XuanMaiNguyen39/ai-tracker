// Starts the monthly research. The owner runs it, after npm run collect:
//   npm run research                  show what it would read and what it can cost. Spends nothing
//   npm run research -- --yes         do it, with the real agents. This spends Console credit
//   npm run research -- --yes 5       the same, but spend at most 5 dollars
//   npm run research -- 2026-12       another month than this one
// It stops before scoring until the Scorer has been compared with people's scores (npm run agents:test -- --yes people).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { claude } from "../agents/claude.ts";
import { LONGEST } from "../agents/jobs.ts";
import { withRole } from "../collector/collect.ts";
import { connect } from "../db/connect.ts";
import { migrate, type Db } from "../db/migrate.ts";
import { allowance, HELD, KEEP, MOST_SCORED, openRuns, research, textOf, waiting } from "./research.ts";

/** What is waiting, and the most it can cost. Nothing goes online but the database. */
export async function preview(db: Db, month: string, folder: string) {
  const runs = await openRuns(db, month);
  const docs = await waiting(db, runs, month);
  const texts = docs.map((d) => textOf(folder, d)).filter((t) => t !== null);
  return { runs, documents: docs.length, withText: texts.length, most: KEEP, characters: texts.reduce((n, t) => n + Math.min(t.length, LONGEST), 0), scored: MOST_SCORED, held: HELD, limitCents: runs.length ? await allowance(db, runs) : 0 };
}

/** Whether the newest comparison with people's scores passed. No comparison means no. */
export function peoplePassed(folder: URL): boolean {
  if (!existsSync(folder)) return false;
  for (const name of readdirSync(folder).filter((n) => n.endsWith(".json")).sort().reverse()) {
    const gate = JSON.parse(readFileSync(new URL(name, folder), "utf8")).gates?.find((g: { name: string }) => g.name === "people");
    if (gate) return gate.passed === true;
  }
  return false;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const words = process.argv.slice(2).filter((w) => w !== "--yes");
  const folder = new URL("../../private/", import.meta.url).href;
  try {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date());
    const most = words.find((w) => /^\d{1,2}(\.\d\d)?$/.test(w));
    const rest = words.filter((w) => w !== most);
    const month = `${rest[0] ?? today.slice(0, 7)}-01`;
    if (rest.length > 1 || !/^20\d\d-(0[1-9]|1[0-2])-01$/.test(month)) throw new Error("Give a month like 2026-12, or nothing for this month, and if you like the most to spend, like 5");
    if (!process.env.DATABASE_URL) throw new Error("The online database is not linked on this Mac");
    const { db, close } = await connect(process.env.DATABASE_URL);
    try {
      if (!process.argv.includes("--yes")) {
        // A look changes nothing, so it does not update the tables either.
        const { rows } = await db.query("select from public.migration where name = '008_monthly.sql'");
        if (!rows.length) throw new Error("The online database does not have package 5's tables yet");
        const p = await withRole(db, "pipeline", () => preview(db, month, folder));
        console.log(p.runs.length ? `${p.documents} documents are waiting, and ${p.withText} have a text to read. At most ${p.most} are read and ${p.scored} items scored.\nIt can spend at most $${(p.limitCents / 100).toFixed(2)}. Nothing has been spent. To start: npm run research -- --yes` : "Nothing is waiting for this month. Collect first: npm run collect");
      } else {
        await migrate(db);
        await withRole(db, "owner", () => db.query("select desk.close_what_is_due()"));
        const platform = await claude();
        const scores = peoplePassed(new URL("../../runs/calibration/", import.meta.url));
        const s = await withRole(db, "pipeline", () => research(db, month, { platform, today, folder, scores, ...(most && { mostCents: Math.round(Number(most) * 100) }), say: (line) => console.log(line) }));
        console.log(`Read ${s.read} documents and left ${s.unread} for later. Found ${s.found} developments. ${s.onDesk} of them wait on your desk because the checker had doubts.\n${s.paused ? "It stopped before scoring, so people can score first." : `${s.live.length} were scored and published, and ${s.held.length} were held back.`}\nThis month's research has cost $${(s.cents / 100).toFixed(2)}. Tell Claude the research has finished.`);
      }
    } finally {
      await close();
    }
  } catch (error) {
    console.error(`Stopped: ${(error as Error).message}\nWhat was finished is saved. The same command carries on from there.`);
    process.exitCode = 1;
  }
}
