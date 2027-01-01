// The monthly run after collection: sort, extract, check, match, score, score blind, write, check the claims, publish.
// Ordinary code decides every step. Agents only answer the tasks in agents/jobs.ts, and code checks each answer.
// Each finished piece is saved at once, so a run that stopped carries on and never pays for the same work twice.
import { existsSync, readFileSync } from "node:fs";
import * as jobs from "../agents/jobs.ts";
import type { Evidence, Job, Tracked } from "../agents/jobs.ts";
import { Purse, run as runJob, settings, type Outcome, type Platform, type Run } from "../agents/session.ts";
import { same, type Material, type Sent } from "../agents/submissions.ts";
import { isCompanySource, PLACES, rank } from "../collector/candidates.ts";
import { inTurn, places, type Turns } from "../collector/collect.ts";
import { add } from "../db/fill.ts";
import type { Db } from "../db/migrate.ts";
import { TOPICS } from "../src/lib/records.ts";
import { allowedResult, QUESTIONS, score, settle, type Levels, type Question, type Scored, type ScoringVersion } from "../src/lib/scoring.ts";

/** The most documents read in full each month: the first 45 as before, and the company search's own places. */
export const KEEP = 45 + PLACES, HELD = 10, BATCH = 25, MOST_SCORED = 30;
const AT_ONCE = 4;
/** The share of the money kept back at each step for the steps after it. Checking and writing must never go without. */
const LEAVE = { sort: 0.6, extract: 0.45, match: 0.35, score: 0.2, write: 0 };
type Step = keyof typeof LEAVE;
/** When the run stops before scoring, only checking comes after reading. */
const LEAVE_PAUSED: typeof LEAVE = { sort: 0.5, extract: 0.25, match: 0, score: 0, write: 0 };

export type Setup = { platform: Platform; today: string; /** Where texts are kept, outside Git. */ folder: string; say?: (line: string) => void; /** The most this start may spend, if less than the runs' own limits. */ mostCents?: number; /** False stops before scoring, so people can score first without seeing the agents' answer. */ scores?: boolean } & Pick<Partial<Run>, "wait" | "everyMs">;
export type Summary = { runs: string[]; read: number; unread: number; headlines: number; found: number; onDesk: number; scored: number; live: string[]; held: string[]; findings: number; advice: number; ideas: number; skills: number; topics: number; cents: number; limitCents: number; ranShort: boolean; /** Stopped before scoring, on purpose. */ paused: boolean };

type Row = Record<string, any>;
type DocRow = { id: number; run_id: string; source_id: string; source: string; title: string; url: string; published: string | null; fingerprint: string; start_up: boolean; is_new: boolean; carried: boolean };
type Part = { at: string; text: string };

/** The money is not there for one more task. The work is left for another day, and not marked as done. */
const SHORT = Symbol("short of money");

export const sentences = (text: string) => text.split(/(?<=[.!?])\s+(?=[A-Z0-9"\u201c{])/).map((s) => s.trim()).filter(Boolean);

export function textOf(folder: string, doc: { source_id: string; run_id: string; fingerprint: string }): string | null {
  const at = places(doc.source_id, doc.run_id, doc.fingerprint);
  for (const place of [at.lasting, at.borrowed]) if (existsSync(new URL(place, folder))) return readFileSync(new URL(place, folder), "utf8");
  return null;
}

/** Documents waiting for this month: from its collections, or carried over by the owner. What the limit left unread stays behind unless the owner adds it on the desk. */
export async function waiting(db: Db, runs: string[], month: string): Promise<DocRow[]> {
  const { rows } = await db.query<DocRow>(
    `select d.id::int, d.run_id, d.source_id, s.publisher as source, d.title, d.url, d.published::text, d.fingerprint, s.start_up_source as start_up, coalesce(s.new_until >= tracker.today(), false) as is_new, d.carried_to is not null as carried
     from tracker.document d join tracker.source s on s.id = d.source_id
     where d.read_state = 'unread' and (d.run_id = any($1) or d.carried_to = $2) order by d.id`, [runs, month]);
  return rows;
}

/** The month's collections that no research has finished yet. */
export async function openRuns(db: Db, month: string): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    `select r.id from tracker.run r where covers_month = $1 and kind in ('automatic', 'one_click') and exists (select from tracker.collection where run_id = r.id)
       and (state in ('waiting', 'stopped') or exists (select from tracker.work where run_id = r.id) and state <> 'finished') order by kind`, [month]);
  return rows.map((r) => r.id);
}

/** What may still be spent: the runs' own limits, and what is left of the month's. */
export async function allowance(db: Db, runs: string[]): Promise<number> {
  const { rows: [m] } = await db.query<Row>(
    `select (select sum(cap_cents) from tracker.run where id = any($1))::float - (select coalesce(sum(cost_cents), 0) from tracker.agent_session where run_id = any($1))::float as run_left,
       (select value from tracker.setting where name = 'month_cap_cents')::text::float
         - (select coalesce(sum(cost_cents), 0) from tracker.agent_session where date_trunc('month', started_at at time zone 'Pacific/Auckland') = date_trunc('month', now() at time zone 'Pacific/Auckland'))::float as month_left`, [runs]);
  return Math.max(0, Math.min(m!.run_left, m!.month_left));
}

export async function research(connection: Db, month: string, setup: Setup): Promise<Summary> {
  const db = inTurn(connection);
  const runs = await openRuns(db, month);
  if (!runs.length) throw new Error("There is nothing to research for this month. Collect first: npm run collect");
  // The first run keeps the books. If a stopped run is taken up again, it keeps the collections it began with.
  const { rows: [begun] } = await db.query<{ run_id: string; result: { runs: string[] } }>("select run_id, result from tracker.work where key = 'runs' and run_id = any($1) order by done_at limit 1", [runs]);
  const lead = begun?.run_id ?? runs[0]!;
  const mine = begun?.result.runs ?? runs;
  if (!begun) await db.query("insert into tracker.work (run_id, key, result) values ($1, 'runs', $2)", [lead, JSON.stringify({ runs })]);
  try {
    return await new Research(db, month, lead, mine, setup).go();
  } catch (error) {
    await db.query("update tracker.run set state = 'stopped', step = $2 where id = any($1)", [mine, `Stopped: ${(error as Error).message}`.slice(0, 300)]);
    throw error;
  }
}

class Research {
  #purse = new Purse(0);
  #limits = settings();
  #short = false;
  #version!: ScoringVersion & { id: string; level_wording: Record<Question, string[]> };
  readonly db: Turns; readonly month: string; readonly lead: string; readonly runs: string[]; readonly setup: Setup;
  constructor(db: Turns, month: string, lead: string, runs: string[], setup: Setup) {
    this.db = db; this.month = month; this.lead = lead; this.runs = runs; this.setup = setup;
  }

  async go(): Promise<Summary> {
    await this.#settleSessions();
    this.#purse = new Purse(Math.min(await allowance(this.db, this.runs), this.setup.mostCents ?? Infinity));
    const { rows: [version] } = await this.db.query<any>("select id, weights, limits, level_wording from tracker.scoring_version where active_from <= $1 order by active_from desc, id desc limit 1", [this.setup.today]);
    this.#version = version;

    const docs = await this.#once("documents", async () => (await waiting(this.db, this.runs, this.month)).map((d) => d.id)) as number[];
    const { chosen, headlines, topics } = await this.#sort(docs);
    const { read, onDesk } = await this.#extract(chosen, topics);
    if (this.setup.scores === false) return this.#pause({ read, onDesk, headlines, unread: chosen.length - read });
    const scored = await this.#score();
    return this.#write(scored, { read, onDesk, headlines, unread: chosen.length - read });
  }

  /** New developments are already listed as "Not scored yet". The same command goes on from here later. */
  async #pause(counts: Pick<Summary, "read" | "onDesk" | "headlines" | "unread">): Promise<Summary> {
    await this.db.query("update tracker.run set state = 'waiting', step = 'New developments are listed. Waiting for people to score before the agents do' where id = any($1)", [this.runs]);
    const { rows: [n] } = await this.db.query<{ found: number; cents: number; cap: number }>(
      `select (select count(*) from tracker.item where run_id = any($1))::int as found, (select coalesce(sum(cost_cents), 0) from tracker.agent_session where run_id = any($1))::float as cents, (select sum(cap_cents) from tracker.run where id = any($1))::float as cap`, [this.runs]);
    return { runs: this.runs, ...counts, found: n!.found, scored: 0, live: [], held: [], findings: 0, advice: 0, ideas: 0, skills: 0, topics: 0, cents: n!.cents, limitCents: n!.cap, ranShort: this.#short, paused: true };
  }

  // Shared tools ---------------------------------------------------------------------------------------------------

  async #step(step: string) {
    this.setup.say?.(step);
    await this.db.query("update tracker.run set state = 'running', step = $2 where id = any($1)", [this.runs, step]);
  }

  /** A crash can leave a session without its cost. It is asked for now, so the limits count it. */
  async #settleSessions() {
    const { rows } = await this.db.query<{ id: string }>("select id from tracker.agent_session where run_id = any($1) and finished_at is null", [this.runs]);
    for (const { id } of rows) await this.#closeSession(id, (await this.setup.platform.cost(id)).cents, "interrupted");
  }
  #closeSession = (id: string, cents: number, reason: string) =>
    this.db.query("update tracker.agent_session set cost_cents = $2, stop_reason = $3, finished_at = now() where id = $1", [id, cents, reason]);

  /** Does one piece of work, or gives back what it gave last time. The records it makes are saved with it, all or nothing. */
  async #once<T>(key: string, work: () => Promise<T | typeof SHORT>, save?: (db: Db, result: T) => Promise<void>): Promise<T | null> {
    const { rows: [done] } = await this.db.query<{ result: { value: T } }>("select result from tracker.work where run_id = $1 and key = $2", [this.lead, key]);
    if (done) return done.result.value;
    const value = await work();
    if (value === SHORT) { this.#short = true; return null; }
    await this.db.atomic(async (db) => {
      await save?.(db, value as T);
      await db.query("insert into tracker.work (run_id, key, result) values ($1, $2, $3)", [this.lead, key, JSON.stringify({ value })]);
    });
    return value as T;
  }

  /** Gives one task to an agent, with one fresh try if it breaks. A platform that cannot be reached stops the run, which can be taken up again. */
  async #ask<T>(step: Step, run: string, job: Job<T>): Promise<Outcome<T> | typeof SHORT> {
    const { platform, wait, everyMs } = this.setup;
    const limitCents = this.#limits[job.agent].limit_cents;
    const noted: Platform = { ...platform, start: async (j, limit) => {
      const session = await platform.start(j, limit);
      await this.db.query("insert into tracker.agent_session (id, run_id, agent, version, model) values ($1, $2, $3, $4, $5)", [session.id, run, j.agent, session.version, this.#limits[j.agent].model]);
      return session;
    } };
    for (let attempt = 1; ; attempt++) {
      try {
        const outcome = await this.#purse.use(limitCents, () => runJob(noted, job, { limitCents, ...(wait && { wait }), ...(everyMs !== undefined && { everyMs }) }), (this.setup.scores === false ? LEAVE_PAUSED : LEAVE)[step] * this.#purse.limitCents);
        if (!outcome) return SHORT;
        await this.#closeSession(outcome.session, outcome.cents, outcome.state);
        if (attempt === 2 || outcome.value !== null || outcome.state === "limit" || outcome.state === "dropped") return outcome;
      } catch (error) {
        if (attempt === 2) throw error;
      }
    }
  }

  /** Side by side. After a break no new work starts, but work under way is finished and saved first. */
  async #each<A>(list: A[], work: (one: A) => Promise<void>, atOnce = AT_ONCE) {
    let next = 0, broken: unknown = null;
    await Promise.all(Array.from({ length: atOnce }, async () => {
      while (next < list.length && broken === null) await work(list[next++]!).catch((error) => { broken ??= error; });
    }));
    if (broken !== null) throw broken;
  }

  // Steps ----------------------------------------------------------------------------------------------------------

  async #sort(ids: number[]) {
    await this.#step("Sorting titles");
    const { rows } = await this.db.query<DocRow>(
      `select d.id::int, d.run_id, d.source_id, s.publisher as source, d.title, d.url, d.published::text, d.fingerprint, s.start_up_source as start_up, coalesce(s.new_until >= tracker.today(), false) as is_new, d.carried_to is not null as carried
       from tracker.document d join tracker.source s on s.id = d.source_id where d.id = any($1) order by d.id`, [ids]);
    const saved = await this.#once("texts", async () => {
      const seen = new Set<string>(), titles: number[] = [], copies: number[] = [];
      let headlines = 0;
      for (const doc of rows) {
        const text = textOf(this.setup.folder, doc);
        const title = `${doc.source_id}\n${same(doc.title).toLowerCase()}\n${same(text ?? "").slice(0, 500)}`;
        if (!text) headlines++; // a headline and a link alone can prove nothing, so no money is spent on it
        else if (seen.has(title)) copies.push(doc.id);
        else { seen.add(title); titles.push(doc.id); }
      }
      // The company search is ranked by code first. What earns no place stays unread, and the owner can add it on the desk.
      const all = rows.map((d) => ({ ...d, source: d.source_id, text: textOf(this.setup.folder, d) ?? "" }));
      const searched = all.filter((d) => titles.includes(d.id) && isCompanySource(d.source) && !d.carried);
      const { rows: short } = await this.db.query<{ name: string }>(
        `select t.short_name as name from tracker.theme t left join tracker.item_theme i on i.theme_id = t.id group by t.id, t.short_name having count(i.item_id) < 2`);
      const { chosen } = rank(searched, all.filter((d) => !isCompanySource(d.source)), short.map((t) => t.name));
      const companies = chosen.slice(0, PLACES).map((c) => c.id);
      const left = new Set(searched.map((d) => d.id).filter((id) => !companies.includes(id)));
      return { titles: titles.filter((id) => !left.has(id)), copies, headlines, companies };
    }, (db, { copies }) => this.#mark(db, copies, "dropped"));
    const docs = saved!.titles.map((id) => rows.find((d) => d.id === id)!);

    type Sorted = { id: number; keep: boolean; topic: string | null; relevance: number; start_up: boolean };
    const sorted: Sorted[] = [];
    const batches = Array.from({ length: Math.ceil(docs.length / BATCH) }, (_, i) => docs.slice(i * BATCH, (i + 1) * BATCH));
    await this.#each(batches.map((batch, i) => ({ batch, i })), async ({ batch, i }) => {
      const result = await this.#once<Sorted[]>(`sort:${i}`, async () => {
        const outcome = await this.#ask("sort", this.lead, jobs.sort(batch.map((d) => ({ id: `D${d.id}`, title: d.title, summary: (textOf(this.setup.folder, d) ?? "").slice(0, 300), source: d.source }))));
        if (outcome === SHORT) return SHORT;
        // If the Sorter fails, the documents are kept.
        return outcome.value?.rows.map((r) => ({ id: Number(r.id.slice(1)), keep: r.keep, topic: r.topic, relevance: r.relevance, start_up: r.start_up }))
          ?? batch.map((d) => ({ id: d.id, keep: true, topic: null, relevance: 1, start_up: d.start_up }));
      }, (db, list) => this.#mark(db, list.filter((r) => !r.keep).map((r) => r.id), "dropped"));
      sorted.push(...(result ?? []));
    });

    const kept = sorted.filter((r) => r.keep).sort((a, b) => b.relevance - a.relevance || b.id - a.id);
    const by = new Map(docs.map((d) => [d.id, d]));
    const searched = new Set(saved!.companies);
    const rest = kept.filter((r) => !searched.has(r.id));
    const first = new Set([...rest.filter((r) => r.start_up || by.get(r.id)!.start_up).slice(0, HELD), ...rest.filter((r) => by.get(r.id)!.is_new).slice(0, HELD)]);
    for (const r of rest) if (first.size < KEEP - PLACES) first.add(r);
    for (const r of kept) if (searched.has(r.id)) first.add(r);
    const chosen = kept.filter((r) => first.has(r)).map((r) => by.get(r.id)!);
    return { chosen, headlines: saved!.headlines, topics: new Map(sorted.map((r) => [r.id, r.topic])) };
  }

  #mark = async (db: Db, ids: number[], state: "read" | "dropped") => { await db.query("update tracker.document set read_state = $2, carried_to = null where id = any($1)", [ids, state]); };

  /** Items an agent may be told about. The most recent hundred are enough to match against. */
  async #tracked(): Promise<Tracked[]> {
    const { rows } = await this.db.query<Tracked>(
      `select id, short_name as name, title, organisation, event_date::text from tracker.item
       where status <> 'rejected' and merged_into is null and short_name is not null order by event_date desc, id limit 100`);
    return rows;
  }

  async #extract(chosen: DocRow[], topics: Map<number, string | null>) {
    await this.#step(`Reading ${chosen.length} documents`);
    const tracked = await this.#tracked();
    const found = new Map<number, Sent<"submit_document">>();
    await this.#each(chosen, async (doc) => {
      const result = await this.#once(`extract:${doc.id}`, async () => {
        const text = textOf(this.setup.folder, doc);
        if (!text) return null; // borrowed for 7 days only, and the time has passed
        const outcome = await this.#ask("extract", doc.run_id, jobs.extract({ title: doc.title, url: doc.url, published: doc.published, text }, this.setup.today, tracked));
        return outcome === SHORT ? SHORT : outcome.value;
      }, (db, value) => (value ? this.#mark(db, [doc.id], "read") : Promise.resolve()));
      if (result) found.set(doc.id, result);
    });

    await this.#step("Matching findings with what is already tracked");
    // One at a time and oldest first, so a later report of the same news finds the item the first one made.
    for (const doc of [...chosen].sort((a, b) => (a.published ?? "").localeCompare(b.published ?? "") || a.id - b.id)) {
      const value = found.get(doc.id);
      if (value?.listing) await this.#match(doc, value);
    }
    await this.#each(chosen, async (doc) => {
      const value = found.get(doc.id);
      if (value?.report_findings.length) await this.#findings(doc, value.report_findings, topics.get(doc.id) ?? null);
    });
    const { rows: [desk] } = await this.db.query<{ n: number }>("select count(*)::int as n from tracker.item where run_id = any($1) and status = 'candidate' and merged_into is null", [this.runs]);
    return { read: found.size, onDesk: desk!.n };
  }

  async #match(doc: DocRow, found: Sent<"submit_document">) {
    await this.#once(`match:${doc.id}`, async () => {
      const outcome = await this.#ask("match", doc.run_id, jobs.match(found, await this.#tracked()));
      // Without an answer the finding still counts, but it waits on the owner's desk and readers do not see it.
      return outcome === SHORT || !outcome.value ? { item: null, same_announcement: false, checked: false, problems: [] } : { item: outcome.value.item, same_announcement: outcome.value.same_announcement, checked: true, problems: outcome.value.listing_problems };
    }, async (db, m) => {
      const { rows: [link] } = await db.query<{ url: string | null }>("select case when tracker.link_is_allowed($1, $2) then $2 end as url", [doc.source_id, doc.url]);
      let id = m.item;
      if (!id) {
        const { listing } = found;
        id = await add(db, "item", { run_id: doc.run_id, ...listing!, first_seen: this.setup.today }) as string;
        // The owner sees why it was held back.
        if (!m.checked || m.problems.length) await db.query("update tracker.item set owner_note = $2 where id = $1", [id, m.checked ? `The checker questioned: ${m.problems.map((p) => `${p.field}: ${p.problem}`).join("; ")}` : "The checker could not finish"]);
      }
      await db.query("insert into tracker.item_source (item_id, source_id, url, document_id) values ($1, $2, $3, $4) on conflict do nothing", [id, doc.source_id, link!.url, doc.id]);
      if (m.item && m.same_announcement) return; // a copy adds a source, not new proof
      for (const { suggested_item, ...e } of found.evidence) {
        await add(db, "evidence", { ...e, item_id: id, source_id: doc.source_id, run_id: doc.run_id, document_id: doc.id, url: link!.url, checked: this.setup.today, check_result: "passed" });
      }
      if (!m.item && m.checked && !m.problems.length) await db.query("update tracker.item set status = 'listed', listing_checked_at = now() where id = $1", [id]);
    });
  }

  /** Figures from reports. The Verifier compares each with its passage before a reader may see it. */
  async #findings(doc: DocRow, list: Sent<"submit_document">["report_findings"], topic: string | null) {
    await this.#once(`findings:${doc.id}`, async () => {
      const told = list.flatMap((f) => [f.finding, f.meaning]);
      const outcome = await this.#ask("match", doc.run_id, jobs.claims(told, list.map((f, i) => ({ id: `P${i + 1}`, finding: f.supporting_passage, figure: f.figure, unit: f.unit, sample: f.sample, kind: "survey", published: f.published, source: doc.source }))));
      if (outcome === SHORT) return SHORT;
      const wrong = new Set(outcome.value?.claims.filter((c) => c.verdict === "not_supported").map((c) => c.sentence) ?? told.map((_, i) => i + 1));
      return list.map((_, i) => !wrong.has(i * 2 + 1) && !wrong.has(i * 2 + 2));
    }, async (db, sound) => {
      const { rows: [link] } = await db.query<{ url: string | null }>("select case when tracker.link_is_allowed($1, $2) then $2 end as url", [doc.source_id, doc.url]);
      for (const [i, { supporting_passage, ...f }] of list.entries()) {
        if (sound[i]) await add(db, "report_finding", { ...f, source_id: doc.source_id, run_id: doc.run_id, document_id: doc.id, topic, url: link!.url, claims_checked_at: new Date() });
      }
    });
  }

  /** Checked evidence for some items. Notes carried over from the trial records may hold a firm's own words, so no agent gets them. */
  async #evidence(items: string[]): Promise<(Evidence & { item: string; private: boolean })[]> {
    const { rows } = await this.db.query<any>(
      `select * from (select distinct on (e.id) e.id, coalesce(i.merged_into, i.id) as item, e.revision, e.finding, e.figure, e.unit, e.sample, e.period, e.kind::text, e.direction, e.published::text, s.publisher as source, e.supporting_passage as passage,
         s.lane = 'person_only' and r.kind = 'owner' as private, e.check_result
       from tracker.evidence e join tracker.item i on i.id = e.item_id join tracker.source s on s.id = e.source_id join tracker.run r on r.id = e.run_id
       where coalesce(i.merged_into, i.id) = any($1) order by e.id, e.revision desc) x where check_result = 'passed' order by id`, [items]);
    return rows.map(({ check_result, ...e }) => ({ ...e, private: e.private === true }));
  }

  /** Points, label and the levels as stored. Funding alone never raises Result, whatever the agent answered. */
  #count(value: Sent<"submit_score">, evidence: Evidence[]): { levels: Levels; scored: Scored } {
    const levels = Object.fromEntries(QUESTIONS.map((q) => [q, value[q].level])) as Levels;
    levels.result = allowedResult(levels.result, evidence.filter((e) => value.result.evidence.includes(e.id)).map((e) => e.kind));
    return { levels, scored: score(levels, this.#version) };
  }

  async #score(): Promise<string[]> {
    await this.#step("Scoring");
    const wanted = await this.#once("to score", async () => {
      const { rows } = await this.db.query<{ id: string }>(
        `select distinct coalesce(i.merged_into, i.id) as id from tracker.evidence e join tracker.item i on i.id = e.item_id
         where e.run_id = any($1) and coalesce((select status from tracker.item where id = i.merged_into), i.status) in ('listed', 'provisional', 'live', 'archived') order by id`, [this.runs]);
      const evidence = await this.#evidence(rows.map((r) => r.id));
      // Enough evidence: a measured figure, or something firmer than a company's own announcement.
      const enough = (e: Evidence) => e.kind !== "funding" && (Boolean(e.figure) || !["vendor_claim", "release"].includes(e.kind));
      return rows.map((r) => ({ id: r.id, list: evidence.filter((e) => e.item === r.id) }))
        .filter(({ list }) => list.some(enough) && !list.some((e) => e.private))
        .sort((a, b) => new Set(b.list.map((e) => e.source)).size - new Set(a.list.map((e) => e.source)).size || b.list.filter(enough).length - a.list.filter(enough).length || a.id.localeCompare(b.id))
        .slice(0, MOST_SCORED).map((r) => r.id);
    });
    const done: string[] = [];
    await this.#each(wanted!, async (item) => {
      const evidence = (await this.#evidence([item])).map(({ item: _, private: __, ...e }) => e) as (Evidence & { revision: number })[];
      const { rows: [named] } = await this.db.query<{ title: string }>("select title from tracker.item where id = $1", [item]);
      const job = () => jobs.scoreItem(named!.title, evidence.map(({ revision, ...e }) => e), this.#version.level_wording);
      const once = (kind: string, step: Step) => this.#once(`${kind}:${item}`, async () => {
        const outcome = await this.#ask(step, this.lead, job());
        return outcome === SHORT ? SHORT : outcome.value && { value: outcome.value, session: outcome.session, version: outcome.version };
      });
      const first = await once("score", "score");
      if (!first) return; // it stays listed as "Not scored yet"
      const a = this.#count(first.value, evidence);
      // Only a possible Gold gets the second score, and that session is not told a first one exists.
      const second = a.scored.label === "Gold" ? await once("blind", "write") : null;
      const b = second && this.#count(second.value, evidence);
      const { label, heldReason } = settle(a.scored, b?.scored, this.#version);
      await this.#once(`scored:${item}`, async () => 0, async (db) => {
        const insert = async (s: NonNullable<typeof first>, c: typeof a, more: Row) => {
          const id = await add(db, "score", {
            item_id: item, run_id: this.lead, scoring_version: this.#version.id, agent_session_id: s.session, agent_version: s.version, model: this.#limits.scorer.model, ...c.levels, points: c.scored.points,
            ...Object.fromEntries(QUESTIONS.map((q) => [`${q}_reason`, s.value[q].reason])), ...more,
          }) as number;
          for (const q of QUESTIONS) for (const e of new Set(s.value[q].evidence)) await add(db, "score_evidence", { score_id: id, question: q, evidence_id: e, evidence_revision: evidence.find((x) => x.id === e)!.revision }, "score_id");
          return id;
        };
        const pair = second && b ? await insert(second, b, { scored_by: "blind_agent", label: b.scored.label }) : null;
        await insert(first, a, { scored_by: "agent", label, held_reason: heldReason, blind_pair_id: pair });
      });
      done.push(item);
    });
    return done.sort();
  }

  /** Writes, has every sentence checked, writes once more if some fail, and says which sentences still have no support. */
  async #written<T>(key: string, make: () => Job<T>, parts: (value: T) => Part[], evidence: Evidence[]): Promise<{ value: T; bad: Set<string> } | null> {
    const figures = new Map(evidence.map((e) => [e.id, [e.figure, e.unit].filter(Boolean).join(" ")]));
    const spoken = (text: string) => text.replace(/\{\{(?:evidence|report):([A-Z]+-\d+)\.figure\}\}/g, (_, id) => figures.get(id) ?? "[no figure]");
    let draft: { value: T; bad: Set<string> } | null = null;
    for (const round of [1, 2]) {
      const value = await this.#once<T | null>(`${key}:text ${round}`, async () => {
        const job = make();
        if (draft) job.message += `\n\nThis is a second draft. A checker found no support for these sentences, so leave out what they claim:\n${jobs.outside("refused", [...draft.bad].join("\n"))}`;
        const outcome = await this.#ask("write", this.lead, job);
        return outcome === SHORT ? SHORT : outcome.value;
      });
      if (!value) return draft;
      const list = [...new Set(parts(value).flatMap((p) => sentences(p.text)))];
      const wrong = !list.length ? [] : await this.#once<number[] | null>(`${key}:check ${round}`, async () => {
        const outcome = await this.#ask("write", this.lead, jobs.claims(list.map(spoken), evidence));
        return outcome === SHORT ? SHORT : outcome.value && outcome.value.claims.filter((c) => c.verdict === "not_supported").map((c) => c.sentence);
      });
      if (!wrong) return draft; // nothing unchecked is ever published
      draft = { value, bad: new Set(wrong.map((n) => list[n - 1]!)) };
      if (!draft.bad.size) return draft;
    }
    return draft;
  }

  async #write(scored: string[], counts: Pick<Summary, "read" | "onDesk" | "headlines" | "unread">): Promise<Summary> {
    await this.#step("Writing and checking the texts");
    const { rows: items } = await this.db.query<Row>(
      `select id, short_name, title, organisation, topic::text, event_date::text, whats_new, status::text from tracker.item where status in ('listed', 'provisional', 'live') and merged_into is null order by event_date desc, id limit 150`);
    const { rows: findings } = await this.db.query<Row>(
      `select f.id, f.topic::text, f.finding, f.meaning, f.figure, f.unit, f.sample, f.firm, f.published::text, f.run_id = any($1) as is_new
       from tracker.report_finding f join tracker.source s on s.id = f.source_id join tracker.run r on r.id = f.run_id
       where f.claims_checked_at is not null and f.review_state <> 'rejected' and not (s.lane = 'person_only' and r.kind = 'owner') order by f.published desc, f.id limit 80`, [this.runs]);
    const all = await this.#evidence(items.map((i) => i.id));
    const closed = new Set(all.filter((e) => e.private).map((e) => e.item));
    const usable = items.filter((i) => !closed.has(i.id));
    const plain = (list: typeof all): Evidence[] => list.map(({ item, private: _, ...e }) => e);
    const asEvidence = (f: Row): Evidence => ({ id: f.id, finding: `${f.finding} ${f.meaning}`, figure: f.figure, unit: f.unit, sample: f.sample, kind: "survey", published: f.published, source: f.firm });
    const build = (subjects: Row[], reports: Row[]) => {
      const mine = all.filter((e) => subjects.some((i) => i.id === e.item));
      // What an item says about itself counts as given, so a sentence that repeats its listing can be checked.
      const listings: Evidence[] = subjects.map((i) => ({ id: i.id, finding: `${i.title}. ${i.organisation}, ${i.event_date}.`, kind: "release", published: i.event_date, source: i.organisation }));
      const m: Material = {
        items: subjects.map((i) => i.id), findings: reports.map((f) => f.id),
        figures: [...mine.filter((e) => e.figure).map((e) => `{{evidence:${e.id}.figure}}`), ...reports.filter((f) => f.figure).map((f) => `{{report:${f.id}.figure}}`)],
        names: [...subjects.flatMap((i) => [i.short_name, i.title, i.organisation]), ...reports.map((f) => f.firm), ...mine.map((e) => e.source)],
      };
      const material = {
        items: subjects.map((i) => ({ id: i.id, name: i.short_name, title: i.title, organisation: i.organisation, date: i.event_date, evidence: plain(mine.filter((e) => e.item === i.id)) })),
        report_findings: reports.map(({ is_new, topic, ...f }) => f),
      };
      return { m, material, evidence: [...plain(mine), ...reports.map(asEvidence), ...listings] };
    };

    type Topic = Sent<"submit_topic">;
    const FIELDS = ["finding", "headline", "what_happened", "why_it_matters", "action_consultant", "action_engineer", "action_student"] as const;
    const texts = new Map<string, Record<string, string>>(), held: string[] = [];
    const readings: { topic: string; reading: Topic["reading"] }[] = [];
    const clean = (text: string, bad: Set<string>) => sentences(text).filter((s) => !bad.has(s)).join(" ");
    const busy = TOPICS.filter((t) => usable.some((i) => i.topic === t && scored.includes(i.id)) || findings.some((f) => f.topic === t && f.is_new));
    await this.#each([...busy], async (topic) => {
      const now = usable.filter((i) => i.topic === topic && scored.includes(i.id)).map((i) => i.id);
      const { m, material, evidence } = build(usable.filter((i) => i.topic === topic).slice(0, 20), findings.filter((f) => f.topic === topic).slice(0, 15));
      const missing = now.filter((id) => !m.items.includes(id));
      const asked = now.filter((id) => m.items.includes(id));
      const result = await this.#written(`topic:${topic}`, () => jobs.writeTopic(topic, asked, material, m),
        (v) => [...v.items.flatMap((i) => FIELDS.map((f) => ({ at: `${i.item} ${f}`, text: i[f] }))), { at: "stands", text: v.reading.where_it_stands }, { at: "missing", text: v.reading.missing_proof }], evidence);
      held.push(...missing);
      if (!result) return void held.push(...asked);
      for (const i of result.value.items) {
        const kept = Object.fromEntries(FIELDS.map((f) => [f, clean(i[f], result.bad)]));
        if (FIELDS.every((f) => kept[f])) texts.set(i.item, kept); else held.push(i.item);
      }
      const reading = { ...result.value.reading, where_it_stands: clean(result.value.reading.where_it_stands, result.bad), missing_proof: clean(result.value.reading.missing_proof, result.bad) };
      if (reading.where_it_stands && reading.missing_proof) readings.push({ topic, reading });
    });
    for (const id of scored) if (!texts.has(id) && !held.includes(id)) held.push(id);

    // Advice, ideas and skills look across all topics, at what readers will be able to open.
    const shown = usable.filter((i) => texts.has(i.id) || (i.status === "live" && !held.includes(i.id))).slice(0, 40);
    const wide = build(shown, findings.slice(0, 40));
    const cards = async <T extends { basis: string[] }>(key: string, make: () => Job<any>, field: string): Promise<T[]> => {
      if (!busy.length || !(wide.m.items.length + wide.m.findings.length)) return [];
      const words = (card: Row) => Object.entries(card).filter(([name, v]) => typeof v === "string" && !["reader", "kind", "field", "topic"].includes(name)).map(([, v]) => v as string);
      const result = await this.#written<any>(key, make, (v) => v[field].flatMap((c: Row, i: number) => words(c).map((text) => ({ at: `${i}`, text }))), wide.evidence);
      return result ? result.value[field].filter((c: Row) => !words(c).some((w) => sentences(w).some((s) => result.bad.has(s)))) : [];
    };
    const [advice, ideas, skills] = await Promise.all([
      cards<Sent<"submit_advice">["advice"][number]>("advice", () => jobs.writeAdvice(wide.material, wide.m), "advice"),
      cards<Sent<"submit_ideas">["ideas"][number]>("ideas", () => jobs.writeIdeas(wide.material, wide.m), "ideas"),
      cards<Sent<"submit_skills">["skills"][number]>("skills", () => jobs.writeSkills(wide.material, wide.m), "skills"),
    ]);

    await this.#step("Publishing");
    const summary = await this.db.atomic((db) => this.#publish(db, { texts, readings, advice, ideas, skills, held, scored, counts }));
    this.setup.say?.(summary.ranShort ? "Finished, but the spending limit left some work undone" : "Finished");
    return summary;
  }

  /** Everything goes live together or not at all. */
  async #publish(db: Db, p: { texts: Map<string, Record<string, string>>; readings: { topic: string; reading: Sent<"submit_topic">["reading"] }[]; advice: Row[]; ideas: Row[]; skills: Row[]; held: string[]; scored: string[]; counts: Pick<Summary, "read" | "onDesk" | "headlines" | "unread"> }): Promise<Summary> {
    const now = new Date();
    const { rows: notRead } = await db.query<Row>(
      `select s.publisher, case when c.result = 'refused' then 'not allowed' else 'could not be reached' end as why from tracker.collection c join tracker.source s on s.id = c.source_id where c.run_id = any($1) and c.result <> 'read'
       union select s.publisher, 'not read this month' from tracker.source s where s.lane = 'person_only' and s.switched_on
         and not exists (select from tracker.reading_note n join tracker.run r on r.id = n.run_id where n.source_id = s.id and not n.draft and not n.skipped and r.covers_month = $2) order by publisher`, [this.runs, this.month]);
    await db.query("insert into tracker.issue (month, sources_not_read) values ($1, $2) on conflict (month) do update set sources_not_read = excluded.sources_not_read", [this.month, JSON.stringify(notRead)]);

    for (const [item, words] of p.texts) {
      for (const [kind, body] of Object.entries(words)) await add(db, "text_block", { item_id: item, run_id: this.lead, kind, body, claims_checked_at: now, live_at: now });
      await db.query(
        `update tracker.item i set status = 'live', current_score_id = (select max(id) from tracker.score where item_id = i.id and run_id = $2 and scored_by = 'agent'),
           last_evidence = (select max(published) from tracker.evidence where item_id = i.id and check_result = 'passed'),
           caution = caution or a.words is not null, caution_reason = coalesce(caution_reason, a.words), review_state = 'not_yet_reviewed'
         from (select (select finding from tracker.evidence where item_id = $1 and direction = 'contradicts' and check_result = 'passed' order by published desc, id desc limit 1) as words) a
         where i.id = $1`, [item, this.lead]);
    }
    const { rows: found } = await db.query("update tracker.report_finding set live_at = $2 where run_id = any($1) and claims_checked_at is not null and live_at is null returning id", [this.runs, now]);

    const live = { issue_id: this.month, run_id: this.lead, claims_checked_at: now, live_at: now };
    const write = async (table: string, column: string, { basis, ...fields }: Row) => {
      const id = await add(db, table, { ...live, ...fields });
      for (const on of new Set<string>(basis)) await add(db, "basis", { [column]: id, [on.startsWith("R") ? "report_finding_id" : "item_id"]: on });
    };
    /** Last time's texts step aside only when there are new ones to take their place. */
    const replace = async (table: string, column: string, cards: Row[], but = "true") => {
      if (cards.length) await db.query(`update tracker.${table} set replaced_at = $2 where issue_id = $1 and replaced_at is null and ${but}`, [this.month, now]);
      for (const card of cards) await write(table, column, card);
    };
    for (const { topic, reading } of p.readings) await replace("topic_reading", "topic_reading_id", [{ topic, ...reading }], `topic = '${topic}'`);
    await replace("reader_advice", "advice_id", p.advice);
    await replace("idea", "idea_id", p.ideas, "owner_status is null"); // an idea the owner is following stays
    await replace("skill", "skill_id", p.skills);

    const { rows: [spent] } = await db.query<{ cents: number; cap: number }>("select (select coalesce(sum(cost_cents), 0) from tracker.agent_session where run_id = any($1))::float as cents, (select sum(cap_cents) from tracker.run where id = any($1))::float as cap", [this.runs]);
    await db.query(
      `update tracker.run r set state = 'finished', step = $2, finished_at = now(), cost_cents = (select coalesce(sum(cost_cents), 0) from tracker.agent_session where run_id = r.id) where id = any($1)`,
      [this.runs, this.#short ? "Published. The spending limit left some work undone" : "Published"]);
    const summary: Summary = {
      runs: this.runs, ...p.counts, found: (await db.query("select id from tracker.item where run_id = any($1)", [this.runs])).rows.length, scored: p.scored.length, live: [...p.texts.keys()].sort(), held: [...new Set(p.held)].sort(),
      findings: found.length, advice: p.advice.length, ideas: p.ideas.length, skills: p.skills.length, topics: p.readings.length, cents: spent!.cents, limitCents: spent!.cap, ranShort: this.#short, paused: false,
    };
    await db.query("insert into tracker.work (run_id, key, result) values ($1, 'summary', $2)", [this.lead, JSON.stringify(summary)]);
    return summary;
  }
}
