// Loads the real developments used to try out the screens. The records are in private/trial.json, which never leaves
// this Mac except into the owner's own private database. Scores are marked as trial scores.
import { add, addScore, fillEmpty } from "./fill.ts";
import type { Db } from "./migrate.ts";
import { addPageTexts, addTheme, addVersions, updateOutlooks, type NewMilestone, type NewTakeaway, type NewTheme } from "./radar.ts";

type Row = Record<string, any>;
export type Trial = {
  month: string; checked: string; sources: Row[]; reports: Row[]; items: Row[]; advice: Row[]; topics: Row[]; ideas: Row[]; skills: Row[]; learning: Row[]; notRead: string[];
};

/** The approved themes, from private/radar.json. */
export type TrialRadar = { month: string; themes: NewTheme[]; milestones: NewMilestone[]; takeaways: NewTakeaway[] };

export const loadTrial = (db: Db, trial: Trial, radar?: TrialRadar) => fillEmpty(db, async (database) => {
  const run = await fill(database, trial);
  if (!radar) return;
  await addVersions(database);
  const themes = new Map<string, string>();
  for (const theme of radar.themes) themes.set(theme.short, (await addTheme(database, radar.month, theme)).theme);
  await updateOutlooks(database, radar.month);
  await addPageTexts(database, radar.month, run, themes, radar.milestones, radar.takeaways);
});

async function fill(db: Db, { month, checked, ...trial }: Trial): Promise<string> {
  const run = await add(db, "run", { kind: "owner", covers_month: month, started_on: checked, cap_cents: 0, state: "finished", step: "Trial records from the approved screens" });
  for (const source of trial.sources) await add(db, "source", source);
  const lane = Object.fromEntries(trial.sources.map((s) => [s.id, s.lane]));

  let serial = 0;
  /** Where a record came from. Person-only sources have a note; the others have a document entry without its text. */
  const origin = async (source: string, title: string, url: string, published: string) =>
    lane[source] === "person_only"
      ? { reading_note_id: await add(db, "reading_note", { source_id: source, run_id: run, draft: false, saved_at: checked, title, published, what_they_found: "Taken from the approved screens", how_they_know: "See the source", why_it_matters: "See the item" }) }
      : { document_id: await add(db, "document", { source_id: source, run_id: run, title, url, published, fingerprint: `trial-${++serial}`, read_state: "read" }) };

  // Texts name a figure by its key, such as {{support.gain}}. The database wants the record's number.
  const references = new Map<string, string>();
  const ids = new Map<string, string>();
  const idOf = (key: string) => ids.get(key) ?? fail(`Nothing is called ${key}`);
  const filled = (words: string) => words.replace(/\{\{([\w.]+)\}\}/g, (_, key) => references.get(key) ?? fail(`No figure is called ${key}`));

  for (const { key, source, ...r } of trial.reports) {
    const id = await add(db, "report_finding", { ...r, source_id: source, run_id: run, about_itself: false, claims_checked_at: checked, live_at: checked, ...(await origin(source, r.firm, r.url, r.published)) });
    ids.set(key, id);
    references.set(key, `{{report:${id}.figure}}`);
  }

  for (const i of trial.items) {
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
  return run;
}

function fail(message: string): never {
  throw new Error(message);
}
