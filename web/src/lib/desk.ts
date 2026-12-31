// What the owner's desk shows and does. The database allows nothing beyond this: see db/migrations/016_desk_month.sql.
import { atDesk, type Query } from "./database.ts";
import { workOut } from "./work-out.ts";

export type Month = { month: string; in_use: boolean; closes_at: string | Date; may_start: boolean; started: boolean; adding_paused: boolean; first_month: boolean };
export type Reading = {
  id: string; name: string; url: string; read_every: string; draft: boolean | null; title: string | null; published: string | null; what_they_found: string | null; how_they_know: string | null; why_it_matters: string | null;
  nothing_new: boolean | null; skipped: boolean | null; saved_at: string | null; last_note: { title: string; found: string; month: string } | null; quote?: string;
};
export type DeskSignal = { id: string; title: string; organisation: string; event_date: string; kind: "opportunity" | "risk" | "rule" | null; level: Level | null; held_back: string | null; evidence: { finding: string; figure: string | null; unit: string | null; publisher: string; url: string | null }[] | null };
export type Chance = { id: string; name: string; area: string; before: number; after: number; enough: boolean; signals: { id: number; title: string; publisher: string; direction: string; taken_out: boolean; reason: string | null; applied: number | null }[] | null };
export type Proposal = { id: number; kind: "joined" | "merged" | "split" | "left"; title: string; reason: string; decision: "waiting" | "approved" | "kept"; followed: number; themes: { name: string; claim: string | null; start: number | null; reasons: string | null }[] };
export type Find = { id: number; title: string; publisher: string; url: string; reason: string; terms_result: "allowed" | "unclear" | "barred" | null; terms_url: string | null; terms_clause: string | null; decision: string; decided_by: string | null; stopped: boolean; source_id: string | null };
export type Unread = { id: number; title: string; url: string; publisher: string; added: boolean };
export type Run = { kind: string; state: string; step: string | null; documents: number; cents: number };
export type Desk = { month: Month; reading: Reading[]; signals: DeskSignal[]; chances: Chance[]; proposals: Proposal[]; finds: Find[]; unread: Unread[]; runs: Run[] };
export type DeskSource = {
  id: string; name: string; url: string; covers: string | null; terms_say: string | null; how_we_keep: string | null; needs_first: string | null; basis: string | null; terms_url: string | null; terms_checked: string | null; check_by: string | null;
  terms_changed: boolean; stopped_on: string | null; how: "automatic" | "start" | "you" | "off" | null; connected: boolean; may_ask: boolean; permission_by: string | null; permission_on: string | null; permission_covers: string | null; found_by: string; is_new: boolean | null;
};

export const LEVELS = ["act_now", "look_closer", "watch", "low_priority"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_NAMES: Record<Level, string> = { act_now: "Act now", look_closer: "Look closer", watch: "Watch", low_priority: "Low priority" };

/** Null while the online database has not been given the desk yet, so the page can say so. */
async function orNull<T>(steps: (query: Query) => Promise<T>): Promise<T | null> {
  try {
    await atDesk((query) => query("select desk.close_what_is_due()")); // a month past its time closes before anything is shown or changed
    return await atDesk(steps);
  } catch (error) {
    if (["42501", "3F000", "42P01", "42883"].includes((error as { code?: string }).code ?? "")) return null; // no right, no such place, view or function
    throw error;
  }
}

export const getDesk = () => orNull(async (query): Promise<Desk> => {
  const month = (await query<Month>("select * from desk.month"))[0]!;
  const quotes = new Map((await query<{ id: string; quote: string }>("select id, quote from desk.quotes")).map((q) => [q.id, q.quote]));
  return {
    month,
    reading: (await query<Reading>("select * from desk.reading order by reading_order nulls last, name")).map((r) => ({ ...r, quote: quotes.get(r.id) })),
    signals: (await query<DeskSignal>("select * from desk.signals order by event_date desc, id")).sort((a, b) => rank(a) - rank(b)),
    chances: await query<Chance>("select * from desk.chances order by sort_order, id"),
    proposals: await query<Proposal>("select * from desk.proposals order by id"),
    finds: await query<Find>("select * from desk.finds order by decision <> 'waiting', id"),
    unread: await query<Unread>("select * from desk.unread order by id"),
    runs: await query<Run>("select kind, state, step, documents, cents from desk.runs where month = $1 and kind in ('automatic', 'one_click') order by kind", [month.month]),
  };
});
/** Held back by the checker first, then Act now. */
const rank = (s: DeskSignal) => (s.held_back ? -1 : s.level ? LEVELS.indexOf(s.level) : LEVELS.length);

export const isRead = (r: Reading) => r.draft === false && !r.skipped;
export const stateOf = (r: Reading) => (r.draft === null ? "" : r.draft ? "Draft" : r.skipped ? "Skipped" : r.nothing_new ? "Nothing new" : "Saved");
/** A theme is on the Chances tab when a signal of this month touched it. */
export const movedThemes = (chances: Chance[]) => chances.filter((c) => c.signals?.some((s) => s.applied !== null || s.taken_out));

export const getSources = () => orNull((query) => query<DeskSource>("select * from desk.sources order by lower(name)"));

const call = (sql: string, values: unknown[] = []) => atDesk((query) => query(sql, values));
export const start = () => call("select desk.start_month()");
export type Note = { source: string; how: string; title: string | null; published: string | null; found: string | null; know: string | null; why: string | null; quote: string | null };
export const saveNote = (n: Note) => call("select desk.save_note($1, $2, $3, $4::date, $5, $6, $7, $8)", [n.source, n.how, n.title, n.published, n.found, n.know, n.why, n.quote]);
export const decideTheme = (id: number, approve: boolean) => call("select desk.decide_theme($1, $2)", [id, approve]);
export const decideFind = (id: number, choice: string) => call("select desk.decide_find($1, $2)", [id, choice]);
export const pauseAdding = (paused: boolean) => call("select desk.pause_adding($1)", [paused]);
export const carry = (id: number, yes: boolean) => call("select desk.carry($1, $2)", [id, yes]);
export const addLink = (link: string, note: string) => call("select desk.add_link($1, $2)", [link, note]);
export const finish = (month: string) => call("select desk.finish_month($1::date)", [month]);
export const markSource = (id: string, what: string) => call("select desk.mark_source($1, $2)", [id, what]);
export const clearSource = (id: string, who: string, on: string | null, covers: string) => call("select desk.clear_source($1, $2, $3::date, $4)", [id, who, on, covers]);

/** Works the chance out again for each theme a step touched, in the same all-or-nothing step. */
async function again(query: Query, claims: string[]) {
  if (!claims.length) return;
  const [{ month }] = (await query<{ month: string }>("select month from desk.month")) as [{ month: string }];
  for (const r of await workOut(query, "desk", month, claims)) await query("select desk.save_outlook($1, $2, $3)", [r.claim, r.version, JSON.stringify(r.step)]);
}
export const judge = (id: string, decision: string, reason: string | null, lowerTo: string | null) => atDesk(async (query) =>
  again(query, [...new Set((await query<{ claim: string }>("select desk.judge($1, $2, $3, $4) as claim", [id, decision, reason, lowerTo])).map((r) => r.claim))]));
export const takeOut = (id: number, reason: string) => atDesk(async (query) => again(query, (await query<{ claim: string }>("select desk.take_out($1, $2) as claim", [id, reason])).map((r) => r.claim)));
export const putBack = (id: number) => atDesk(async (query) => again(query, (await query<{ claim: string }>("select desk.put_back($1) as claim", [id])).map((r) => r.claim)));
