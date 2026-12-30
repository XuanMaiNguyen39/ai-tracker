// The functions each page calls. A frozen issue is read from its own copies, so it never changes;
// every other view is read live. Both come back in the same shape.
import { read, type Query } from "./database.ts";
import { addMonths, figureText, type Figures, type Reader, type Topic } from "./words.ts";
import { LABELS, type Label, type Levels, type Question, type ScoringVersion } from "./scoring.ts";

export type Item = {
  id: string; status: "listed" | "provisional" | "live" | "archived"; review_state: string; short_name: string; title: string; event_date: string; month: string;
  organisation: string; topic: Topic; whats_new: string; action: string; action_reader: Reader; start_up: boolean; caution: boolean; caution_reason: string | null;
  first_seen: string; last_evidence: string | null; label: Label | null; points: number | null; result: number | null; proof: number | null; trial_score: boolean; on_map: boolean;
  texts: Record<"finding" | "headline" | "what_happened" | "why_it_matters" | `action_${Reader}`, string> | null;
  sources: { source: string; publisher: string; view: string; url: string | null }[];
};
export type Evidence = {
  id: string; item_id: string; publisher: string; publisher_view: string; credit_line: string | null; finding: string; figure: string | null; unit: string | null;
  sample: string | null; period: string | null; url: string | null; published: string; checked: string; kind: string; direction: "supports" | "contradicts";
};
export type Score = Levels & Record<`${Question}_reason`, string> & { id: number; item_id: string; scoring_version: string; points: number; label: Label; held_reason: string | null; override_reason: string | null; is_current: boolean; agent_version: string | null };
export type Report = { id: string; topic: Topic | null; figure: string | null; unit: string | null; finding: string; meaning: string; firm: string; published: string; sample: string; url: string | null; about_itself: boolean; data_covered: string | null; publisher_interest: string | null; from_new_source: boolean; credit_line: string | null; covers_month: string };
type Written = { id: number; issue_id: string; review_state: string; rests_on: string[] | null };
export type Advice = Written & { reader: Reader; body: string };
export type TopicReading = Written & { topic: Topic; nothing_new: boolean; where_it_stands: string; missing_proof: string };
export type Idea = Written & { kind: "start_up" | "product" | "proposal"; field: "our_domain" | "open_field"; title: string; problem: string; who_pays: string; why_now: string; first_test: string; proves_it_wrong: string; owner_status: string | null };
export type Skill = Written & { topic: Topic; name: string; what_was_found: string; first_step: string; best_label: Label | null };
export type LearningOption = { id: number; name: string; provider: string; url: string | null; status: string; what_to_know: string | null; last_checked: string | null };
export type Find = { id: number; title: string; publisher: string; url: string; topic: Topic | null };
export type Source = { id: string; name: string; publisher: string; url: string; lane: string | null; route: string; is_new: boolean | null; person_only: boolean };
export type IssueRow = { month: string; frozen_at: string | null; sources_not_read: { publisher: string; why: string }[] };

type Records = { item: Item; evidence: Evidence; score: Score; report_finding: Report; advice: Advice; topic_reading: TopicReading; idea: Idea; skill: Skill; learning_option: LearningOption };
const VIEWS: Record<keyof Records, string> = { item: "items", evidence: "evidence", score: "scores", report_finding: "report_findings", advice: "advice", topic_reading: "topic_readings", idea: "ideas", skill: "skills", learning_option: "learning_options" };
const BY_ISSUE = ["advice", "topic_reading", "idea", "skill"];

/** What the Issue menu chose: one month, everything, or the current month. */
export type Issue = IssueRow & { chosen: string | undefined; all: boolean; current: boolean; months: IssueRow[]; corrections: { record_id: string; original: string; replacement: string; reason: string; made_on: string }[]; problem: { last: string | null; month: string; state: string; why: string | null } | null };

const json = async <T>(query: Query, sql: string, values?: unknown[]) => (await query<{ row: T }>(sql, values)).map((r) => r.row);

async function findIssue(query: Query, chosen: string | undefined): Promise<Issue | null> {
  const months = await json<IssueRow>(query, "select to_jsonb(v) as row from pilot.issues v order by month desc");
  const latest = months[0] ?? { month: new Date().toISOString().slice(0, 7) + "-01", frozen_at: null, sources_not_read: [] };
  const all = chosen === "all";
  const wanted = chosen === undefined || all ? latest : months.find((m) => m.month.slice(0, 7) === chosen);
  if (!wanted) return null;
  // "All time" always reads the live records, even when the latest month is closed.
  const issue = all ? { ...wanted, frozen_at: null } : wanted;
  const corrections = issue.frozen_at ? await json<any>(query, "select to_jsonb(v) as row from pilot.corrections v where issue_id = $1 order by made_on", [issue.month]) : [];
  const runs = await json<any>(query, "select to_jsonb(v) as row from pilot.updates v where kind in ('automatic', 'one_click', 'baseline') order by at desc, id desc limit 50");
  const last = runs[0];
  const failed = last && (last.state === "failed" || last.state === "stopped");
  const problem = failed ? { last: runs.find((r) => r.state === "finished")?.at ?? null, month: last.covers_month, state: last.state, why: last.step } : null;
  return { ...issue, chosen, all, current: wanted === latest, months, corrections, problem };
}

/** One kind of record, as this issue shows it. */
async function records<K extends keyof Records>(query: Query, issue: Issue, kind: K): Promise<Records[K][]> {
  if (issue.frozen_at) return json(query, "select copy as row from pilot.issue_records where issue_id = $1 and record_type = $2 order by length(record_id), record_id", [issue.month, kind]);
  const month = BY_ISSUE.includes(kind) && !issue.all ? "where issue_id = $1" : "where $1::date is not null";
  return json(query, `select to_jsonb(v) as row from pilot.${VIEWS[kind]} v ${month} order by length(v.id::text), v.id`, [issue.month]);
}

function figuresIn(evidence: Evidence[], reports: Report[]): Figures {
  const figures: Figures = {};
  for (const e of evidence) if (e.figure) figures[e.id] = { text: figureText(e.figure, e.unit), url: e.url, source: e.publisher };
  for (const r of reports) if (r.figure) figures[r.id] = { text: figureText(r.figure, r.unit), url: r.url, source: r.firm };
  return figures;
}

const newestFirst = (a: Item, b: Item) => b.event_date.localeCompare(a.event_date) || a.id.localeCompare(b.id);
const bestFirst = (a: Item, b: Item) => (b.points ?? -1) - (a.points ?? -1) || newestFirst(a, b);

/** Opens an issue and loads what nearly every page needs. Null when there is no such issue. */
const page = <T>(chosen: string | undefined, more: (query: Query, issue: Issue, base: { items: Item[]; evidence: Evidence[]; reports: Report[]; figures: Figures }) => Promise<T>) =>
  read(async (query) => {
    const issue = await findIssue(query, chosen);
    if (!issue) return null;
    const evidence = await records(query, issue, "evidence");
    const reports = await records(query, issue, "report_finding");
    const base = { items: (await records(query, issue, "item")).sort(newestFirst), evidence, reports, figures: figuresIn(evidence, reports) };
    return { issue, ...base, ...(await more(query, issue, base)) };
  });

export const getDashboard = (chosen?: string) =>
  page(chosen, async (query, issue, { items }) => ({
    advice: await records(query, issue, "advice"),
    topics: await records(query, issue, "topic_reading"),
    finds: issue.frozen_at ? [] : await json<Find>(query, "select to_jsonb(v) as row from pilot.finds v order by published desc nulls last, id desc limit 5"),
    settings: await settings(query),
    moved: await whatMoved(query, issue, items),
  }));

export const getEvidenceMap = (chosen?: string) =>
  page(chosen, async (query, issue, { items }) => ({
    onMap: items.filter((i) => i.on_map || (issue.all && i.status === "archived" && i.label && i.label !== "Unproven")).sort(bestFirst),
    scores: (await records(query, issue, "score")).filter((s) => s.is_current),
  }));

export const getItem = (id: string, chosen?: string) =>
  page(chosen, async (query, issue, { items }) => {
    const item = items.find((i) => i.id === id);
    if (!item) return { item: null, score: null, version: null, history: [], calls: [] };
    const score = (await records(query, issue, "score")).find((s) => s.item_id === id && s.is_current) ?? null;
    const version = score ? (await json<ScoringVersion & { id: string; level_wording: Record<Question, string[]> }>(query, "select to_jsonb(v) as row from pilot.scoring_versions v where id = $1", [score.scoring_version]))[0]! : null;
    const history = await query<{ month: string; points: number; label: Label; version: string }>(
      `select issue_id::text as month, (copy ->> 'points')::float as points, copy ->> 'label' as label, copy ->> 'scoring_version' as version
       from pilot.issue_records where record_type = 'score' and copy ->> 'item_id' = $1 and issue_id <= $2 order by issue_id`, [id, issue.month]);
    if (score && !issue.frozen_at && !history.some((h) => h.month === issue.month)) history.push({ month: issue.month, points: score.points, label: score.label, version: score.scoring_version });
    const calls = await json<{ issue_id: string; label: Label; after_months: number; grade: string; reason: string }>(query, "select to_jsonb(v) as row from pilot.calls v where item_id = $1 and grade is not null and issue_id <= $2 order by issue_id, after_months", [id, issue.month]);
    return { item, score, version, history, calls };
  });

export const listIdeas = (chosen?: string) => page(chosen, async (query, issue) => ({ ideas: await records(query, issue, "idea") }));

export const listSkills = (chosen?: string) =>
  page(chosen, async (query, issue) => {
    const rank = (s: Skill) => (s.best_label ? LABELS.indexOf(s.best_label) : -1);
    return { skills: (await records(query, issue, "skill")).sort((a, b) => rank(b) - rank(a) || a.id - b.id), options: await records(query, issue, "learning_option") };
  });

export type Search = { q: string; topic?: Topic; label?: Label | "none" };
export const searchItems = (search: Search, chosen?: string) =>
  page(chosen, async (query, issue, { items, reports }) => {
    const terms = search.q.toLowerCase().split(/\s+/).filter(Boolean);
    const has = (...fields: (string | null | undefined)[]) => {
      const text = fields.join(" ").toLowerCase();
      return terms.every((term) => text.includes(term));
    };
    const topic = (t: Topic | null) => !search.topic || t === search.topic;
    const label = (l: Label | null) => !search.label || (search.label === "none" ? !l : l === search.label);
    return {
      foundItems: items.filter((i) => topic(i.topic) && label(i.label) && has(i.short_name, i.title, i.organisation, i.whats_new, ...Object.values(i.texts ?? {}))),
      foundReports: search.label ? [] : reports.filter((r) => topic(r.topic) && has(r.firm, r.finding, r.meaning)),
      foundSkills: search.label ? [] : (await records(query, issue, "skill")).filter((s) => topic(s.topic) && has(s.name, s.what_was_found, s.first_step)),
    };
  });

export const getDesk = () => page(undefined, async (query) => ({ sources: await sources(query) }));
export const listSources = () => page(undefined, async (query) => ({ sources: await sources(query) }));
const sources = (query: Query) => json<Source>(query, "select to_jsonb(v) as row from pilot.sources v order by publisher, name");

async function settings(query: Query) {
  const rows = await query<{ name: string; value: number }>("select name, value from pilot.settings");
  const value = (name: string) => Number(rows.find((r) => r.name === name)?.value);
  return { highlights: value("highlights_per_month"), months: value("calendar_months"), stalledAfter: value("stalled_after_months") };
}

export type Moved = { since: string; added: Item[]; raised: [Item, Label][]; lowered: [Item, Label][]; stalled: Item[]; archived: Item[] } | null;
/** Compares this issue with the last frozen one before it. Null when it is the first. */
async function whatMoved(query: Query, issue: Issue, items: Item[]): Promise<Moved> {
  const before = issue.months.find((m) => m.frozen_at && m.month < issue.month);
  if (!before) return null;
  const old = new Map((await json<Item>(query, "select copy as row from pilot.issue_records where issue_id = $1 and record_type = 'item'", [before.month])).map((i) => [i.id, i]));
  const { stalledAfter } = await settings(query);
  const limit = addMonths(issue.month, 1 - stalledAfter); // counts this month, so three months back from its end
  const rank = (label: Label | null) => (label ? LABELS.indexOf(label) : -1);
  const changed = items.flatMap((i): [Item, Label][] => {
    const was = old.get(i.id)?.label;
    return was && i.label && was !== i.label ? [[i, was]] : [];
  });
  return {
    since: before.month,
    added: items.filter((i) => !old.has(i.id)),
    raised: changed.filter(([i, was]) => rank(i.label) > rank(was)),
    lowered: changed.filter(([i, was]) => rank(i.label) < rank(was)),
    stalled: items.filter((i) => i.on_map && old.get(i.id)?.label === i.label && (i.last_evidence ?? i.event_date) < limit),
    archived: items.filter((i) => i.status === "archived" && old.has(i.id) && old.get(i.id)!.status !== "archived"),
  };
}
