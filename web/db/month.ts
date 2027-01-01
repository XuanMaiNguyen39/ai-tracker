// Puts one month's new developments on every page at once: their ratings, theme links, evidence and words, and the page parts that rest on them.
// The file is private/online/<month>.json. Everything is added in one go or not at all, and nothing is deleted.
import { add } from "./fill.ts";
import { addIdeas, type NewIdeas } from "./ideas.ts";
import type { Db } from "./migrate.ts";
import { addMoves, updateOutlooks, type NewMilestone, type NewMove, type NewTakeaway } from "./radar.ts";
import { addRating, type NewRating } from "./rating.ts";
import type { HumanId } from "./skills.ts";

type Row = Record<string, any>;
export type NewSignal = Pick<NewRating, "kind" | "type" | "levels" | "need" | "reasons" | "ownLaunch"> & {
  /** The record's number, and its short name as a second check that it is the right one. */
  item: string; name: string;
  /** Short names of themes. The first is its main theme. */
  themes: string[];
  /** New words for a development the checker questioned. It is listed only once the checker has passed them. */
  listing?: { short_name?: string; title?: string; organisation?: string; whats_new?: string; action?: string; event_date?: string };
  fact: string; what: string; /** Empty where there is nothing useful to tell that reader. */ actions: [consultant: string | null, engineer: string | null, student: string | null];
  function: string; industry: string; region: string;
  /** What bears on a theme's prediction. "neither" is shown and counts for nothing. */
  evidence: { id: string; proof: number; theme: string; direction: "supports" | "contradicts" | "neither"; direct?: boolean; vendor?: boolean; origin: string }[];
};
export type NewMonth = {
  month: string; signals: NewSignal[]; takeaways: NewTakeaway[]; milestones: NewMilestone[]; moves: NewMove[]; ideas?: NewIdeas;
  skills: { name: string; topic: string; themes: string[]; on: string[]; figure?: string; found: string; step: string; practice: string }[];
  links: { human: HumanId; signal: string; theme: string; skill?: string; reason: string }[];
};
/** For each development, the exact sentences the checker has passed. */
export type Passed = Record<string, string[]>;

/** Every sentence about a development that states a fact. */
export const sentences = (s: NewSignal): string[] => [s.listing?.title, s.listing?.whats_new, s.fact, s.what].filter((w): w is string => Boolean(w)).flatMap((w) => w.split(/(?<=[.!?])\s+(?=[A-Z])/));

export async function addMonth(db: Db, given: NewMonth, passed: Passed, today: string): Promise<{ signals: number; listed: number }> {
  await db.exec("begin; set local search_path = tracker");
  try {
    const { month } = given;
    const chances = async () => JSON.stringify((await db.query("select claim_id, after from outlook where issue_id = $1 order by 1", [month])).rows);
    const before = await chances();
    const themes = new Map((await db.query<{ id: string; short_name: string }>("select id, short_name from theme where state <> 'retired'")).rows.map((t) => [t.short_name, t.id]));
    const theme = (short: string) => themes.get(short) ?? fail(`No theme is called ${short}`);
    const run = await add(db, "run", { kind: "owner", covers_month: month, started_on: today, cap_cents: 0, state: "finished", step: "New signals put on the pages" });
    let listed = 0;
    for (const s of given.signals) {
      const { rows: [item] } = await db.query<Row>("select * from item where id = $1 and merged_into is null and status <> 'rejected'", [s.item]);
      if (item?.short_name !== s.name) fail(`${s.item} is not ${s.name}`);
      const unchecked = sentences(s).filter((w) => !passed[s.item]?.includes(w));
      if (unchecked.length) fail(`The checker has not passed this about ${s.name}: ${unchecked[0]}`);
      if (item!.status === "candidate") {
        if (!s.listing) fail(`${s.name} waits on the desk, so it needs corrected words`);
        const words = Object.entries(s.listing!);
        await db.query(`update item set ${words.map(([name], n) => `${name} = $${n + 2}`).join(", ")} where id = $1`, [s.item, ...words.map(([, w]) => w)]);
        await db.query("update item set status = 'listed', listing_checked_at = now(), owner_note = null where id = $1", [s.item]);
        listed++;
      }
      const evidence = (await db.query<{ id: string }>("select distinct id from evidence where item_id = $1 and check_result = 'passed' order by id", [s.item])).rows.map((e) => e.id);
      await addRating(db, { ...s, run, themes: s.themes.map(theme), evidence });
      await db.query("update item set functions = $2, industries = $3, regions = $4 where id = $1", [s.item, [s.function], [s.industry], [s.region]]);
      for (const [kind, body] of Object.entries({ finding: s.fact, what_happened: s.what, action_consultant: s.actions[0], action_engineer: s.actions[1], action_student: s.actions[2] }))
        if (body) await add(db, "text_block", { item_id: s.item, run_id: run, kind, body, claims_checked_at: today, live_at: today });
      for (const e of s.evidence) await addSignal(db, run, month, s, theme(e.theme), e, evidence);
    }
    for (const t of given.takeaways) {
      const { rows } = await db.query("update takeaway set run_id = $3, theme_id = $4, sentence = $5, action = $6, figure = $7, figure_meaning = $8, source_line = $9 where issue_id = $1 and reader = $2 returning id", [month, t.reader, run, theme(t.theme), t.sentence, t.action, t.figure, t.meaning, t.source]);
      if (!rows.length) await add(db, "takeaway", { issue_id: month, run_id: run, theme_id: theme(t.theme), reader: t.reader, sentence: t.sentence, action: t.action, figure: t.figure, figure_meaning: t.meaning, source_line: t.source });
    }
    for (const m of given.milestones) await add(db, "milestone", { theme_id: theme(m.theme), month: m.month, date_words: m.words ?? null, name: m.name, state: m.state, question: m.question ?? null, what: m.what, maker: m.maker ?? null, rank: m.rank ?? 1 });
    await addMoves(db, given.moves);
    if (given.ideas) await addIdeas(db, month, run, today, given.ideas);
    await addNewSkills(db, month, run, today, theme, given);
    await updateOutlooks(db, month);
    // Evidence from before the first chance was set explains it and never moves it.
    if ((await chances()) !== before) fail("A chance would have moved, so nothing was added");
    await db.exec("commit");
    return { signals: given.signals.length, listed };
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

async function addSignal(db: Db, run: string, month: string, s: NewSignal, theme: string, e: NewSignal["evidence"][number], known: string[]): Promise<void> {
  if (!known.includes(e.id)) fail(`${e.id} is not checked evidence about ${s.name}`);
  const { rows: [claim] } = await db.query<{ id: string; starts: string }>("select id, (starts_on + interval '1 month')::date::text as starts from claim where theme_id = $1 and published_at is not null and replaced_at is null", [theme]);
  const { rows: [latest] } = await db.query<Row>("select to_jsonb(v) - 'made_at' as row, published::text as published from evidence v where id = $1 order by revision desc limit 1", [e.id]);
  let revision = latest!.row.revision as number;
  // Evidence never changes, so its Proof level arrives as a new revision.
  if (latest!.row.proof !== e.proof) await add(db, "evidence", { ...latest!.row, revision: ++revision, run_id: run, proof: e.proof });
  // One organisation counts once for a theme, however many reports it gives.
  const { rows: [same] } = await db.query<{ id: number }>(
    `select o.id from origin_group o where o.what = $2 and (exists (select from counted_origin where claim_id = $1 and origin_id = o.id) or exists (select from signal where claim_id = $1 and origin_id = o.id)) limit 1`, [claim!.id, e.origin]);
  const origin = same?.id ?? (await add(db, "origin_group", { what: e.origin }));
  await add(db, "signal", { claim_id: claim!.id, evidence_id: e.id, evidence_revision: revision, origin_id: origin, issue_id: latest!.published < claim!.starts ? null : month, run_id: run, direction: e.direction, bearing: e.direct ? "direct" : "indirect", vendor: e.vendor ?? false });
}

async function addNewSkills(db: Db, month: string, run: string, today: string, theme: (short: string) => string, { skills, links }: NewMonth): Promise<void> {
  const { rows } = await db.query<{ id: number; name: string; place: number }>("select id, name, place from skill where issue_id = $1 and place is not null and replaced_at is null", [month]);
  const ids = new Map(rows.map((r) => [r.name, r.id]));
  let place = Math.max(0, ...rows.map((r) => r.place));
  for (const s of skills) {
    const id = await add(db, "skill", { issue_id: month, run_id: run, claims_checked_at: today, live_at: today, topic: s.topic, name: s.name, what_was_found: s.found, first_step: s.step, place: ++place, figure: s.figure ?? null, practice: s.practice });
    ids.set(s.name, id);
    for (const short of s.themes) await add(db, "skill_theme", { skill_id: id, theme_id: theme(short) }, "skill_id");
    for (const item_id of s.on) await add(db, "basis", { skill_id: id, item_id });
  }
  for (const l of links) {
    const { rows: [e] } = await db.query<{ id: string }>("select id from evidence where item_id = $1 order by made_at desc, id limit 1", [l.signal]);
    await add(db, "skill_link", { issue_id: month, run_id: run, human_skill_id: l.human, item_id: l.signal, theme_id: theme(l.theme), skill_id: l.skill ? (ids.get(l.skill) ?? fail(`No skill is called ${l.skill}`)) : null, evidence_id: e?.id ?? null, reason: l.reason, checked_on: today });
  }
}

function fail(message: string): never {
  throw new Error(message);
}
