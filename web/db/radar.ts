// Puts themes into the database and works out their outlooks. The sum itself is in src/lib/outlook.ts and work-out.ts.
// Used by the monthly run and by the two loaders, sample.ts and trial.ts.
import versions from "../../generated/outlook.json" with { type: "json" };
import { workOut, type Ask } from "../src/lib/work-out.ts";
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
  const query = async (sql: string, values?: unknown[]) => (await db.query<Row>(sql, values)).rows;
  for (const { claim, version, step } of await workOut(query as Ask, "tracker", month)) {
    await db.query("delete from tracker.outlook where claim_id = $1 and issue_id = $2", [claim, month]);
    const { effects, ...one } = step;
    await add(db, "outlook", { claim_id: claim, issue_id: month, version, ...one }, "claim_id");
    for (const e of effects) await add(db, "origin_effect", { claim_id: claim, issue_id: month, origin_id: e.origin, signal_id: e.signal, why: e.why, factor: e.factor, applied: e.applied }, "claim_id");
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

export type NewMove = { side: "services" | "crm"; company: string; what: string; why: string; publisher: string; date: string; url: string };

/** What consulting and CRM firms changed. One that is there already stays as it is, so this can run again. */
export async function addMoves(db: Db, moves: NewMove[]): Promise<number> {
  let added = 0;
  for (const [n, m] of moves.entries()) {
    const { rows } = await db.query("insert into tracker.market_move (side, company, what, why, publisher, date_words, url, rank) values ($1, $2, $3, $4, $5, $6, $7, $8) on conflict (url) do nothing returning id", [m.side, m.company, m.what, m.why, m.publisher, m.date, m.url, n + 1]);
    added += rows.length;
  }
  return added;
}
