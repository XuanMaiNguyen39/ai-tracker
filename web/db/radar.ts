// Puts themes into the database and works out their outlooks. The sum itself is in src/lib/outlook.ts.
// Used by the monthly run and by the two loaders, sample.ts and trial.ts.
import versions from "../../generated/outlook.json" with { type: "json" };
import { outlook, type Rules, type Signal } from "../src/lib/outlook.ts";
import { add } from "./fill.ts";
import type { Db } from "./migrate.ts";

type Row = Record<string, any>;
export type NewTheme = {
  area: "people" | "business" | "technology"; place: number; name: string; short: string; meaning: string; joined: string; question: string;
  claim: { wording: string; plain: string; asked?: string; reading: string; threshold: string; by: string; ends: string; outlook: number; reasons: string };
  /** Separate origins counted by hand when the starting outlook was set. */
  counted?: string[];
};

/** The versions of the weights in settings.yaml. A version already stored is left as it is. */
export async function addVersions(db: Db): Promise<void> {
  for (const [id, rules] of Object.entries(versions)) await db.query("insert into tracker.outlook_version (id, rules) values ($1, $2) on conflict do nothing", [id, JSON.stringify(rules)]);
}

/** Adds a theme with its published claim. "from" is the month whose end its starting outlook describes. */
export async function addTheme(db: Db, from: string, t: NewTheme): Promise<{ theme: string; claim: string }> {
  const theme = await add(db, "theme", { area_id: t.area, name: t.name, short_name: t.short, meaning: t.meaning, joined_because: t.joined, reader_question: t.question });
  await add(db, "theme_position", { theme_id: theme, place: t.place, from_month: from }, "theme_id");
  const c = t.claim;
  const claim = await add(db, "claim", {
    theme_id: theme, wording: c.wording, in_plain_words: c.plain, question_asked: c.asked ?? null, deciding_reading: c.reading, threshold: c.threshold, decided_by: c.by,
    ends_on: c.ends, starts_on: from, starting_outlook: c.outlook, starting_reasons: c.reasons, published_at: from,
  });
  for (const what of t.counted ?? []) await add(db, "counted_origin", { claim_id: claim, origin_id: await add(db, "origin_group", { what }) }, "claim_id");
  return { theme, claim };
}

/** Works out one open month for every open claim, from its signals. Running it again gives the same answer. */
export async function updateOutlooks(db: Db, month: string): Promise<void> {
  const rows = async (sql: string, values: unknown[]) => (await db.query<Row>(sql, values)).rows;
  const newest = (await rows("select id, rules from tracker.outlook_version order by added_on desc, id desc limit 1", []))[0];
  if (!newest) throw new Error("No version of the weights is stored");
  const claims = await rows("select id, starting_outlook as start from tracker.claim where published_at is not null and replaced_at is null and answer is null and starts_on <= $1::date order by id", [month]);
  for (const { id, start } of claims) {
    const months = await rows(
      `select i.month::text as month, v.id as version, v.rules from tracker.issue i join tracker.claim c on c.id = $1
       left join tracker.outlook o on o.claim_id = c.id and o.issue_id = i.month and i.month < $2::date left join tracker.outlook_version v on v.id = o.version
       where i.month between c.starts_on and $2::date order by i.month`, [id, month]);
    const missing = months.slice(0, -1).find((m) => !m.rules);
    if (missing) throw new Error(`${id} has no outlook for ${missing.month}, so ${month} cannot be worked out`);
    const all = await rows(
      `select g.id::text as id, g.origin_id::text as origin, g.direction, g.bearing, g.vendor, e.proof, g.issue_id::text as month, g.removed_in::text as removed
       from tracker.signal g join tracker.evidence e on e.id = g.evidence_id and e.revision = g.evidence_revision
       where g.claim_id = $1 and (g.issue_id is null or g.issue_id <= $2::date) order by g.id`, [id, month]);
    const counted = new Set((await rows("select origin_id::text as origin from tracker.counted_origin where claim_id = $1", [id])).map((c) => c.origin));
    for (const s of all) if (s.month && counted.has(s.origin) && !all.some((b) => !b.month && b.origin === s.origin)) {
      throw new Error(`Signal ${s.id} comes from an origin that was only counted by hand. Record its earlier evidence first`);
    }
    const background = all.filter((s) => !s.month) as unknown as Signal[];
    const steps = outlook(start, months.map((m) => ({
      rules: (m.rules ?? newest.rules) as Rules,
      signals: all.filter((s) => s.month === m.month && s.removed !== m.month) as unknown as Signal[],
      removed: all.filter((s) => s.removed === m.month && s.month !== m.month).map((s) => s.id),
    })), id, background);
    const step = steps.at(-1)!;
    const rules = newest.rules as Rules;
    const byHand = [...counted].filter((origin) => !all.some((s) => s.origin === origin)).length;
    const independent = step.independent + byHand;
    await db.query("delete from tracker.outlook where claim_id = $1 and issue_id = $2", [id, month]);
    await add(db, "outlook", {
      claim_id: id, issue_id: month, version: newest.id, before: step.before, after: step.after, low: step.low, high: step.high, independent, enough: independent >= rules.enough,
      working: { limits: step.hit, undecided: step.undecided },
    }, "claim_id");
    for (const e of step.effects) await add(db, "origin_effect", { claim_id: id, issue_id: month, origin_id: e.origin, signal_id: e.signal, why: e.why, factor: e.factor, applied: e.applied }, "claim_id");
  }
}

export type NewMilestone = { theme: string; month: string; words?: string; name: string; state: "happened" | "coming"; question?: string; what: string; maker?: string; rank?: number };
export type NewTakeaway = { theme: string; reader: string; sentence: string; action: string; figure: string; meaning: string; source: string };

/** Themes are named by their short name, so the loaders' files stay readable. */
export async function addPageTexts(db: Db, month: string, run: string, themes: Map<string, string>, milestones: NewMilestone[], takeaways: NewTakeaway[]): Promise<void> {
  const idOf = (short: string) => themes.get(short) ?? (() => { throw new Error(`No theme is called ${short}`); })();
  for (const m of milestones) await add(db, "milestone", { theme_id: idOf(m.theme), month: m.month, date_words: m.words ?? null, name: m.name, state: m.state, question: m.question ?? null, what: m.what, maker: m.maker ?? null, rank: m.rank ?? 1 });
  for (const t of takeaways) await add(db, "takeaway", { issue_id: month, run_id: run, theme_id: idOf(t.theme), reader: t.reader, sentence: t.sentence, action: t.action, figure: t.figure, figure_meaning: t.meaning, source_line: t.source });
}
