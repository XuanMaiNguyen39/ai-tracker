// Builds a database in a folder on this Mac, for looking at the screens: npm run db:local -- sample|trial
// It is always built afresh in a new folder, because records are never deleted from inside.
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { connect } from "./connect.ts";
import { migrate } from "./migrate.ts";
import { addMoves } from "./radar.ts";
import { addDeskSample, loadSample } from "./sample.ts";
import { loadTrial } from "./trial.ts";
import { syncRegister } from "../collector/register.ts";

const kind = process.argv[2];
if (kind !== "sample" && kind !== "trial") throw new Error("Say which data to load: sample or trial");
const folder = fileURLToPath(new URL(`../.local/${kind}`, import.meta.url));
if (existsSync(folder)) rmSync(folder, { recursive: true });
mkdirSync(folder, { recursive: true });
const { db, close } = await connect(undefined, folder);
await migrate(db);
if (kind === "sample") { await loadSample(db); await addDeskSample(db); }
else {
  const [trial, radar, ratings, ideas, skills, pages] = ["trial", "radar", "ratings", "ideas", "skills", "themes"].map((name) => JSON.parse(readFileSync(new URL(`../../private/${name}.json`, import.meta.url), "utf8")));
  await loadTrial(db, trial, radar, ratings, ideas, skills, pages);
  await addMoves(db, JSON.parse(readFileSync(new URL("../../private/moves.json", import.meta.url), "utf8")));
  await syncRegister(db); // all 50 sources, as the desk shows them
}
const { rows } = await db.query("select status::text, label::text, count(*)::int as n from pilot.items group by 1, 2 order by 1, 2");
console.table(rows);
await close();
