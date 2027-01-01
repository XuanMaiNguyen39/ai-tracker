// Loads the real developments used to try out the screens. The records are in private/trial.json, which never leaves
// this Mac except into the owner's own private database. Scores are marked as trial scores.
import { add, addScore, fillEmpty } from "./fill.ts";
import { addIdeas, type NewIdeas } from "./ideas.ts";
import { addSkills, type NewSkills } from "./skills.ts";
import { addThemePages, type NewThemePage } from "./themes.ts";
import type { Db } from "./migrate.ts";
import { addRating, addRatingVersions, type NewRating } from "./rating.ts";
import { addPageTexts, addTheme, addVersions, updateOutlooks, type NewMilestone, type NewTakeaway, type NewTheme } from "./radar.ts";

type Row = Record<string, any>;
export type Trial = {
  month: string; checked: string; sources: Row[]; reports: Row[]; items: Row[]; advice: Row[]; topics: Row[]; ideas: Row[]; skills: Row[]; learning: Row[]; notRead: string[];
};

/** The approved themes, from private/radar.json. */
export type TrialRadar = { month: string; themes: NewTheme[]; milestones: NewMilestone[]; takeaways: NewTakeaway[] };

/** How each development was judged when the rule was agreed, by its key in trial.json. From private/ratings.json. */
export type TrialRatings = Record<string, Pick<NewRating, "kind" | "type" | "levels" | "need" | "blind"> & { theme: string; fact: string; what: string; actions: string[]; function: string; industry: string; region: string }>;

export type TrialSet = { trial: Trial; radar?: TrialRadar; ratings?: TrialRatings; ideas?: NewIdeas; skills?: NewSkills; pages?: Record<string, NewThemePage> };

export const loadTrial = (db: Db, trial: Trial, radar?: TrialRadar, ratings: TrialRatings = {}, ideas?: NewIdeas, skills?: NewSkills, pages?: Record<string, NewThemePage>) => fillEmpty(db, async (database) => {
  const { run, ids } = await fill(database, { ...trial, ...(ideas ? { ideas: [] } : {}), ...(skills ? { skills: [], learning: [] } : {}) });
  if (radar) await fillRadar(database, run, ids, { trial, radar, ratings, ideas, skills, pages });
});

/**
 * Brings a database that holds only the first version's trial records up to On My Radar. Nothing is deleted.
 * A trial record that is missing from the set is rejected with the reason given, and so is every older text that rests on it.
 * "again" names developments whose words changed: the old record is rejected and a new one is added.
 */
export async function addRadar(db: Db, set: TrialSet & { radar: TrialRadar }, again: string[], reason: string): Promise<{ rejected: number }> {
  const { trial, radar } = set;
  await db.exec("begin; set local search_path = tracker");
  try {
    if ((await db.query("select from theme limit 1")).rows.length) throw new Error("The themes are already in this database");
    const { rows: [first] } = await db.query<{ id: string }>("select id from run where step = $1 order by id limit 1", [STEP]);
    if (!first) fail("The first trial records are not in this database");
    const run = first!.id; // the same trial run, because one day has one
    const ids = new Map<string, string>();
    const references = new Map<string, string>();
    const stale: string[] = [];
    for (const { id, title } of (await db.query<{ id: string; title: string }>("select id, title from item where run_id = $1 and status <> 'rejected' order by id", [run])).rows) {
      const known = trial.items.find((i) => i.title === title && !again.includes(i.key));
      if (known) ids.set(known.key, id);
      else stale.push(id);
    }
    for (const { id, firm } of (await db.query<{ id: string; firm: string }>("select id, firm from report_finding where run_id = $1 and review_state <> 'rejected' order by id", [run])).rows) {
      const known = trial.reports.find((r) => r.firm === firm);
      if (known) ids.set(known.key, id);
      else stale.push(id);
    }
    for (const table of ["reader_advice", "topic_reading", "idea", "skill"]) {
      const column = table === "reader_advice" ? "advice_id" : `${table}_id`;
      await db.query(`update ${table} set review_state = 'rejected' where id in (select ${column} from basis where item_id = any($1) or report_finding_id = any($1))`, [stale]);
    }
    await db.query("update report_finding set review_state = 'rejected' where id = any($1)", [stale]);
    await db.query("update item set status = 'rejected', review_state = 'rejected', owner_note = $2 where id = any($1)", [stale, reason]);
    const listed = new Set((await db.query<{ id: string }>("select id from source")).rows.map((r) => r.id));
    for (const source of trial.sources) if (!listed.has(source.id)) await add(db, "source", source);
    const origin = originOf(db, trial, run, "radar");
    for (const i of trial.items) if (!ids.has(i.key)) await addItem(db, i, { run, checked: trial.checked, ids, references, origin });
    await fillRadar(db, run, ids, set);
    await db.exec("commit");
    return { rejected: stale.length };
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

/** Themes, ratings and the pages' texts, on top of developments that are already there. */
async function fillRadar(database: Db, run: string, ids: Map<string, string>, { trial, radar, ratings = {}, ideas, skills, pages }: TrialSet & { radar: TrialRadar }): Promise<void> {
  await addVersions(database);
  const themes = new Map<string, string>();
  for (const theme of radar.themes) themes.set(theme.short, (await addTheme(database, radar.month, theme)).theme);
  await addRatingVersions(database);
  for (const [key, r] of Object.entries(ratings)) {
    const item = ids.get(key) ?? fail(`Nothing is called ${key}`);
    const known = async (sql: string) => (await database.query(sql, [item])).rows.map((row) => Object.values(row)[0] as string);
    await addRating(database, { ...r, item, run, themes: [themes.get(r.theme) ?? fail(`No theme is called ${r.theme}`)], evidence: await known("select id from tracker.evidence where item_id = $1") });
    await database.query("update tracker.item set functions = $2, industries = $3, regions = $4 where id = $1", [item, [r.function], [r.industry], [r.region]]);
    const written = await known("select kind from tracker.text_block where item_id = $1");
    const texts = { finding: r.fact, what_happened: r.what, action_consultant: r.actions[0], action_engineer: r.actions[1], action_student: r.actions[2] };
    for (const [kind, body] of Object.entries(texts)) if (body && !written.includes(kind)) await add(database, "text_block", { item_id: item, run_id: run, kind, body, claims_checked_at: trial.checked, live_at: trial.checked });
  }
  await updateOutlooks(database, radar.month);
  await addPageTexts(database, radar.month, run, themes, radar.milestones, radar.takeaways);
  // The example ideas name a development by its key.
  if (ideas) await addIdeas(database, radar.month, run, trial.checked, { ...ideas, signals: ideas.signals.map((s) => ({ ...s, item: ids.get(s.item) ?? fail(`Nothing is called ${s.item}`) })) });
  if (skills) await addSkills(database, radar.month, run, trial.checked, themes, (key) => ids.get(key) ?? fail(`Nothing is called ${key}`), skills);
  if (pages) await addThemePages(database, radar.month, trial.checked, themes, pages);
}

async function fill(db: Db, { month, checked, ...trial }: Trial): Promise<{ run: string; ids: Map<string, string> }> {
  const run = await startRun(db, month, checked);
  for (const source of trial.sources) await add(db, "source", source);
  const origin = originOf(db, { ...trial, checked }, run, "trial");

  // Texts name a figure by its key, such as {{support.gain}}. The database wants the record's number.
  const references = new Map<string, string>();
  const ids = new Map<string, string>();
  const idOf = (key: string) => ids.get(key) ?? fail(`Nothing is called ${key}`);
  const filled = fillIn(references);

  for (const { key, source, ...r } of trial.reports) {
    const id = await add(db, "report_finding", { ...r, source_id: source, run_id: run, about_itself: false, claims_checked_at: checked, live_at: checked, ...(await origin(source, r.firm, r.url, r.published)) });
    ids.set(key, id);
    references.set(key, `{{report:${id}.figure}}`);
  }

  for (const i of trial.items) await addItem(db, i, { run, checked, ids, references, origin });

  await add(db, "issue", { month, sources_not_read: JSON.stringify(trial.notRead.map((publisher) => ({ publisher, why: "not read this month" }))) }, "month");
  const live = { issue_id: month, run_id: run, claims_checked_at: checked, live_at: checked };
  const write = async (table: string, column: string, on: string[], fields: Record<string, string>) => {
    const id = await add(db, table, { ...live, ...Object.fromEntries(Object.entries(fields).map(([name, words]) => [name, filled(words)])) });
    for (const key of on) await add(db, "basis", { [column]: id, [trial.reports.some((r) => r.key === key) ? "report_finding_id" : "item_id"]: idOf(key) });
  };
  for (const a of trial.advice) await write("reader_advice", "advice_id", a.on, { reader: a.reader, body: a.body });
  for (const t of trial.topics) await write("topic_reading", "topic_reading_id", t.on, { topic: t.topic, where_it_stands: t.stands, missing_proof: t.missing });
  for (const { on, ...idea } of trial.ideas) await write("idea", "idea_id", on, idea);
  for (const s of trial.skills) await write("skill", "skill_id", s.on, { topic: s.topic, name: s.name, what_was_found: s.found, first_step: s.step });
  for (const option of trial.learning) await add(db, "learning_option", { ...option, last_checked: checked });
  return { run, ids };
}

const STEP = "Trial records from the approved screens";
const startRun = (db: Db, month: string, checked: string): Promise<string> => add(db, "run", { kind: "owner", covers_month: month, started_on: checked, cap_cents: 0, state: "finished", step: STEP });

/** Where a record came from. Person-only sources have a note; the others have a document entry without its text. */
type Origin = (source: string, title: string, url: string, published: string) => Promise<Row>;
function originOf(db: Db, { sources, checked }: Pick<Trial, "sources" | "checked">, run: string, mark: string): Origin {
  const lane = Object.fromEntries(sources.map((s) => [s.id, s.lane]));
  let serial = 0;
  return async (source, title, url, published) =>
    lane[source] === "person_only"
      ? { reading_note_id: await add(db, "reading_note", { source_id: source, run_id: run, draft: false, saved_at: checked, title, published, what_they_found: "Taken from the approved screens", how_they_know: "See the source", why_it_matters: "See the item" }) }
      : { document_id: await add(db, "document", { source_id: source, run_id: run, title, url, published, fingerprint: `${mark}-${++serial}`, read_state: "read" }) };
}

const fillIn = (references: Map<string, string>) => (words: string) => words.replace(/\{\{([\w.]+)\}\}/g, (_, key) => references.get(key) ?? fail(`No figure is called ${key}`));

/** Adds one development with its evidence, trial score and texts. */
async function addItem(db: Db, i: Row, { run, checked, ids, references, origin }: { run: string; checked: string; ids: Map<string, string>; references: Map<string, string>; origin: Origin }): Promise<void> {
  const filled = fillIn(references);
  const id = await add(db, "item", { run_id: run, title: i.title });
  ids.set(i.key, id);
  const evidence: string[] = [];
  for (const { key, source, ...e } of i.evidence ?? []) {
    const from = await origin(source, i.title, e.url, e.published);
    const made = await add(db, "evidence", { ...e, item_id: id, source_id: source, run_id: run, ...from, checked, check_result: "passed", supporting_passage: "document_id" in from ? "Trial record: read the linked source." : null });
    evidence.push(made);
    references.set(`${i.key}.${key}`, `{{evidence:${made}.figure}}`);
  }
  for (const [source, url] of i.links) await add(db, "item_source", { item_id: id, source_id: source, url }, "item_id");
  const score = i.levels ? await addScore(db, { item: id, run, levels: i.levels, reasons: i.reasons, evidence }) : null;
  for (const [kind, body] of Object.entries<string>(i.texts ?? {})) await add(db, "text_block", { item_id: id, run_id: run, kind, body: filled(body), claims_checked_at: checked, live_at: checked });
  const fields: Row = {
    short_name: i.name, event_date: i.on, organisation: i.org, topic: i.topic, whats_new: filled(i.news), action: i.do, action_reader: i.for, start_up: false, listing_checked_at: checked, first_seen: checked,
    caution: Boolean(i.caution), caution_reason: i.caution ? filled(i.caution) : null, last_evidence: score ? i.on : null, current_score_id: score, status: score ? "live" : "listed",
  };
  await db.query(`update tracker.item set ${Object.keys(fields).map((name, n) => `${name} = $${n + 2}`).join(", ")} where id = $1`, [id, ...Object.values(fields)]);
}

function fail(message: string): never {
  throw new Error(message);
}
