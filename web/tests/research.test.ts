// A whole made-up month with pretend agents: nothing goes online or costs money.
// It runs with a login like Neon's, which has no special powers, and with the pipeline's own rights.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { pathToFileURL } from "node:url";
import type { Job } from "../agents/jobs.ts";
import type { Platform } from "../agents/session.ts";
import { withRole } from "../collector/collect.ts";
import { connect } from "../db/connect.ts";
import { add } from "../db/fill.ts";
import { migrate, type Db } from "../db/migrate.ts";
import { research, sentences, type Setup } from "../pipeline/research.ts";
import { peoplePassed } from "../pipeline/run.ts";
import { QUESTIONS } from "../src/lib/scoring.ts";
import { pretend } from "./pretend.ts";

const MONTH = "2027-01-01", TODAY = "2027-01-05";
let db: Db, close = async () => {}, folder = "";
const clear = async () => { await close(); if (folder) rmSync(folder, { recursive: true }); folder = ""; };
after(clear);

const all = async (sql: string, values?: unknown[]) => (await db.query<any>(sql, values)).rows;
const count = async (from: string) => (await all(`select count(*)::int as n from tracker.${from}`))[0].n as number;

/** Made-up documents. The first word of each title tells the pretend agents what to do with it. */
const DOCS = [
  ["papers", "Gold study of claims reading", "A field study found cost fell by 31 percent at Corran Freight."],
  ["papers", "Gold study of claims reading", "A field study found cost fell by 31 percent at Corran Freight."],
  ["news", "Copy of the claims reading news", "Corran Freight again says cost fell by 31 percent."],
  ["papers", "Plain survey of coders", "A survey found 12 percent of coders use it daily."],
  ["news", "Release of a new model", "The company released a model. It gave no measurements."],
  ["news", "Doubtful claim about sales", "The company says sales rose by 8 percent."],
  ["news", "Report on agents in production", "The gateway saw 44 percent of requests come from agents."],
  ["news", "Useless party photos", "Photos from the office party."],
  ["news", "Headline only", ""],
] as const;

async function reset() {
  await clear();
  folder = mkdtempSync(join(tmpdir(), "research-"));
  ({ db, close } = await connect());
  await db.exec("create role boss login createrole; grant create on schema public to boss; do $$ begin execute format('grant create on database %I to boss', current_database()); end $$; set session authorization boss");
  await migrate(db);
  await withRole(db, "owner", async () => {
    const terms = { terms_url: "https://example.com/terms", terms_checked: "2026-12-01" };
    await add(db, "source", { id: "papers", name: "Papers", publisher: "Example Papers", publisher_view: "researcher", url: "https://papers.example.com", lane: "open", route: "api", storage_rule: "may_store_text", ...terms });
    await add(db, "source", { id: "news", name: "News", publisher: "Example News", publisher_view: "vendor", url: "https://news.example.com", lane: "ask_first", route: "feed", clearance: "cleared", cleared_by: "Example Owner", cleared_on: "2026-12-01", basis: "Example permission", ...terms });
    await add(db, "source", { id: "firm", name: "Firm", publisher: "Example Firm", publisher_view: "consultant", url: "https://firm.example.com", lane: "person_only", route: "owner_reads", storage_rule: "notes_only", ...terms });
  });
  await withRole(db, "pipeline", async () => {
    for (const [kind, source, cap] of [["automatic", "papers", 1600], ["one_click", "news", 400]] as const) {
      const run = await add(db, "run", { kind, covers_month: MONTH, started_on: TODAY, cap_cents: cap, state: "waiting", step: "Collected" });
      await add(db, "collection", { run_id: run, source_id: source, result: "read" }, "run_id");
      for (const [i, [from, title, text]] of DOCS.entries()) {
        if (from !== source) continue;
        const place = source === "papers" ? "documents/papers" : `working/${run.replace(":", "-")}`;
        mkdirSync(join(folder, place), { recursive: true });
        if (text) writeFileSync(join(folder, place, `f${i}.txt`), text);
        await add(db, "document", { source_id: source, run_id: run, title, url: `https://${source}.example.com/${i}`, published: "2027-01-03", fingerprint: `f${i}` });
      }
    }
  });
}
beforeEach(reset);

type Answers = { blind?: number; unsupported?: RegExp; stubborn?: boolean };
/** Pretend agents that answer as good ones would. */
function brain({ blind = 4, unsupported, stubborn }: Answers = {}) {
  let golds = 0;
  return (job: Job): any => {
    const task = job.message;
    const ids = (pattern: RegExp) => [...new Set(task.match(pattern) ?? [])];
    switch (job.tool) {
      case "submit_sorting": return { rows: [...task.matchAll(/\{"id":"(D\d+)","title":"([^"]*)"/g)].map(([, id, title]) => ({ id, keep: !title!.startsWith("Useless"), topic: "enterprise_value", relevance: 2, start_up: false, reason: "Because" })) };
      case "submit_document": {
        const body = task.match(/<document-\w+>\n([\s\S]*?)\n<\/document/)![1]!;
        const [title, , , text] = body.split("\n") as [string, string, string, string];
        const figure = text.match(/\d+/)?.[0] ?? null;
        if (title.startsWith("Report")) return { listing: null, evidence: [], links: [], nothing_useful: null, report_findings: [{ figure, unit: "percent", finding: "Agents send many of the requests.", meaning: "Agents are in real use.", firm: "Example News", published: "2027-01-03", sample: "not stated", supporting_passage: text, about_itself: true, data_covered: "Its own gateway", publisher_interest: "It sells the gateway" }] };
        return {
          listing: { short_name: title.slice(0, 30), title, event_date: "2027-01-03", organisation: "Corran Freight", topic: "enterprise_value", whats_new: "It changed how claims are read.", action: "Ask how it was measured.", action_reader: "consultant", start_up: false, capability_marker: "none" },
          evidence: [{ finding: text, figure, unit: figure && "percent", sample: null, period: null, supporting_passage: text, published: "2027-01-03", kind: title.startsWith("Release") ? "release" : "study", direction: "supports", suggested_item: null }],
          report_findings: [], links: [], nothing_useful: null,
        };
      }
      case "submit_match": {
        const known = task.match(/\{"id":"(ITEM-\d+)","name":"Gold/)?.[1] ?? null;
        const finding = task.slice(task.indexOf("<finding-")); // the items already tracked come before it
        const copy = finding.includes("Copy of the claims") && known !== null;
        return { item: copy ? known : null, same_announcement: copy, reason: "Compared", listing_problems: finding.includes("Doubtful") ? [{ field: "title", problem: "The passage does not say so" }] : [] };
      }
      case "submit_claims": {
        const told = [...task.match(/<text-\w+>\n([\s\S]*?)\n<\/text/)![1]!.matchAll(/^(\d+)\. (.*)$/gm)];
        const evidence = ids(/"id":"((?:E|R|ITEM)-\d+|P\d+)"/g).map((s) => s.slice(6, -1));
        return { claims: told.map(([, n, words]) => ({ sentence: Number(n), verdict: unsupported?.test(words!) ? "not_supported" : "supported", evidence: evidence.slice(0, 1), reason: "Compared" })) };
      }
      case "submit_score": {
        const gold = task.includes("Gold study");
        const level = gold ? (golds++ ? blind : 4) : 1;
        return Object.fromEntries(QUESTIONS.map((q) => [q, { level, reason: "Shown", evidence: [ids(/E-\d+/g)[0]], not_enough_evidence: false }]));
      }
      case "submit_topic": {
        const wanted = task.match(/Write the texts for (.*?) and the topic/)![1]!.split(", ").filter((id) => id.startsWith("ITEM"));
        const again = task.includes("second draft");
        const extra = unsupported && (!again || stubborn) ? " Everyone will use it." : "";
        const figure = task.match(/\{\{evidence:E-\d+\.figure\}\}/)?.[0] ?? "some";
        return {
          items: wanted.map((item) => ({ item, finding: "A study measured it.", headline: "Claims cost less", what_happened: `Cost fell by ${figure} percent.${extra}`, why_it_matters: "It was measured.", action_consultant: "Ask for the method.", action_engineer: "Try one form.", action_student: "Read the study." })),
          reading: { nothing_new: false, where_it_stands: "One study is strong.", missing_proof: "A second site is missing.", basis: ids(/(?:ITEM|R)-\d{4}/g).slice(0, 2) },
        };
      }
      case "submit_advice": return { advice: ["consultant", "engineer", "student"].map((reader) => ({ reader, body: `Compare two results before you act as a ${reader}.`, basis: ids(/(?:ITEM|R)-\d{4}/g).slice(0, 2) })) };
      case "submit_ideas": return { ideas: [{ kind: "product", field: "our_domain", title: "Claims checker", problem: "Claims are slow.", who_pays: "Insurers.", why_now: "It was measured.", first_test: "Read ten claims.", proves_it_wrong: "No time saved.", basis: ids(/ITEM-\d{4}/g).slice(0, 1) }] };
      case "submit_skills": return { skills: [{ topic: "enterprise_value", name: "Measuring change", what_was_found: "Studies need a baseline.", first_step: "Time one task.", basis: ids(/ITEM-\d{4}/g).slice(0, 1) }] };
      default: throw new Error(`Nobody asked for ${job.tool}`);
    }
  };
}
const setup = (platform: Platform): Setup => ({ platform, today: TODAY, folder: pathToFileURL(`${folder}/`).href, wait: async () => {}, everyMs: 0 });
const go = (platform: Platform) => withRole(db, "pipeline", () => research(db, MONTH, setup(platform)));
const named = async (start: string) => (await all("select * from tracker.item where title like $1", [`${start}%`]))[0];

test("a whole month goes from documents to published texts", async () => {
  const platform = pretend(brain());
  const s = await go(platform);
  assert.deepEqual({ read: s.read, unread: s.unread, headlines: s.headlines, found: s.found, onDesk: s.onDesk, scored: s.scored, live: s.live.length, held: s.held, findings: s.findings, advice: s.advice, ideas: s.ideas, skills: s.skills, topics: s.topics },
    { read: 6, unread: 0, headlines: 1, found: 4, onDesk: 1, scored: 2, live: 2, held: [], findings: 1, advice: 3, ideas: 1, skills: 1, topics: 1 });

  const gold = await named("Gold");
  assert.equal(gold.status, "live");
  const [score] = await all("select * from tracker.score where id = $1", [gold.current_score_id]);
  assert.deepEqual([score.final_label, score.held_reason, score.blind_pair_id !== null], ["Gold", null, true]);
  assert.equal(await count(`item_source where item_id = '${gold.id}'`), 2, "the copy adds a source");
  assert.equal(await count(`evidence where item_id = '${gold.id}'`), 1, "but it is not new proof");

  assert.equal((await named("Release")).status, "listed", "an announcement without a figure is shown, not scored");
  const doubtful = await named("Doubtful");
  assert.equal(doubtful.status, "candidate");
  assert.match(doubtful.owner_note, /The checker questioned: title/);
  assert.equal(await count("document where read_state = 'dropped'"), 2, "the exact copy and the useless one");
  assert.equal(platform.started.filter((x) => x.job.agent === "sorter").length, 1);
  assert.ok(!platform.started.some((x) => x.job.message.includes("Headline only")), "no money goes on a headline");

  const readers = await withRole(db, "pipeline", () => all("select title from pilot.items order by title"));
  assert.deepEqual(readers.map((r) => r.title), ["Gold study of claims reading", "Plain survey of coders", "Release of a new model"]);
  const runs = await all("select id, state, cost_cents::float as cost from tracker.run order by id");
  assert.deepEqual(runs.map((r) => r.state), ["finished", "finished"]);
  assert.equal(runs[0].cost + runs[1].cost, platform.started.length * 2, "every session is on the books");
  const [issue] = await all("select sources_not_read from tracker.issue");
  assert.deepEqual(issue.sources_not_read, [{ publisher: "Example Firm", why: "not read this month" }]);
  await assert.rejects(go(platform), /nothing to research/);
});

test("a run that breaks anywhere carries on, pays for nothing twice, and ends the same", async () => {
  const whole = pretend(brain());
  await go(whole);
  const wanted = await all("select title, status, review_state from tracker.item order by title");
  const texts = await count("text_block");
  for (const at of [1, 3, 9, 14, 17, 20]) {
    await reset();
    let started = 0, down = true;
    const inner = pretend(brain());
    const shaky: Platform = { ...inner, start: async (job, limit) => {
      if (++started >= at && down) throw new Error("The platform cannot be reached");
      return inner.start(job, limit);
    } };
    await assert.rejects(go(shaky), /cannot be reached/);
    const [stopped] = await all("select state, step from tracker.run where kind = 'automatic'");
    assert.deepEqual([stopped.state, stopped.step], ["stopped", "Stopped: The platform cannot be reached"]);
    assert.equal(await count("text_block"), 0, "nothing half-finished is published");
    down = false;
    await go(shaky);
    assert.equal(inner.started.length, whole.started.length, `broken at ${at}: the same number of paid sessions`);
    assert.deepEqual(await all("select title, status, review_state from tracker.item order by title"), wanted);
    assert.equal(await count("text_block"), texts);
  }
});

test("a session cut off halfway is counted before the run goes on", async () => {
  const inner = pretend(brain());
  let cut = true;
  const platform: Platform = { ...inner, events: async (id) => { if (cut) throw new Error("The Mac went to sleep"); return inner.events(id); } };
  await assert.rejects(go(platform), /went to sleep/);
  assert.equal(await count("agent_session where finished_at is null"), 2);
  cut = false;
  await go(platform);
  assert.equal(await count("agent_session where finished_at is null"), 0);
  assert.equal(await count("agent_session where stop_reason = 'interrupted' and cost_cents = 2"), 2);
});

test("a possible Gold is held when the blind score disagrees", async () => {
  await go(pretend(brain({ blind: 2 })));
  const [score] = await all("select * from tracker.score where id = $1", [(await named("Gold")).current_score_id]);
  assert.equal(score.final_label, "Promising");
  assert.match(score.held_reason, /differ by more than 10 points/);
});

test("an unsupported sentence is written again, and cut if it stays", async () => {
  const platform = pretend(brain({ unsupported: /Everyone/ }));
  await go(platform);
  assert.equal(platform.started.filter((x) => x.job.tool === "submit_topic").length, 2);
  assert.equal(await count("text_block where body like '%Everyone%'"), 0);
  await reset();
  await go(pretend(brain({ unsupported: /Everyone/, stubborn: true })));
  const bodies = await all("select body from tracker.text_block where kind = 'what_happened'");
  assert.ok(bodies.length === 2 && bodies.every((b) => /^Cost fell by \{\{evidence:E-\d+\.figure\}\} percent\.$/.test(b.body)));
});

test("a text that loses a whole part is held back, not shown with a gap", async () => {
  const s = await go(pretend(brain({ unsupported: /A study measured it/ })));
  assert.deepEqual([s.live.length, s.held.length], [0, 2]);
  assert.equal((await named("Gold")).status, "listed");
});

test("at the limit no new session starts, and what was not done is said", async () => {
  await withRole(db, "owner", () => db.query("update tracker.setting set value = '60' where name = 'month_cap_cents'"));
  const platform = pretend(brain());
  const s = await go(platform);
  assert.ok(s.ranShort && s.cents <= 60);
  assert.equal((await all("select step from tracker.run limit 1"))[0].step, "Published. The spending limit left some work undone");
  assert.equal(await count("document where carried_to is not null"), 0, "unread documents carry over only when the owner adds them");
  assert.ok((await count("document where read_state = 'unread'")) > 0);
});

test("it can stop before scoring, and go on later without paying for the first half again", async () => {
  const platform = pretend(brain());
  const start = (scores: boolean) => withRole(db, "pipeline", () => research(db, MONTH, { ...setup(platform), scores }));
  const first = await start(false);
  assert.deepEqual([first.paused, first.found, first.live.length], [true, 4, 0]);
  assert.equal(await count("score"), 0);
  assert.equal((await named("Gold")).status, "listed");
  const paid = platform.started.length;
  assert.equal((await start(false)).found, 4);
  assert.equal(platform.started.length, paid, "starting again costs nothing");
  const second = await start(true);
  assert.deepEqual([second.paused, second.live.length], [false, 2]);
  assert.ok(!platform.started.slice(paid).some((x) => ["sorter", "extractor"].includes(x.job.agent)));
});

test("scoring stays off until the newest comparison with people has passed", () => {
  const at = pathToFileURL(`${folder}/results/`);
  assert.equal(peoplePassed(at), false);
  mkdirSync(at);
  const save = (name: string, gates: object[]) => writeFileSync(new URL(name, at), JSON.stringify({ gates }));
  save("2027-01-01.json", [{ name: "people", passed: true }]);
  save("2027-01-02.json", [{ name: "claims", passed: true }]);
  assert.equal(peoplePassed(at), true);
  save("2027-01-03.json", [{ name: "people", passed: false }]);
  assert.equal(peoplePassed(at), false);
});

test("a start can be given a smaller limit", async () => {
  const s = await withRole(db, "pipeline", () => research(db, MONTH, { ...setup(pretend(brain())), mostCents: 50 }));
  assert.ok(s.ranShort && s.cents <= 50);
});

test("the company search is ranked before any agent sees it, and what earns no place stays on the desk", async () => {
  const text = "The company says its agentic AI handled 40 percent of orders.";
  await withRole(db, "owner", () => add(db, "source", { id: "sec-edgar", name: "Filings", publisher: "SEC", publisher_view: "government", url: "https://www.sec.gov", lane: "open", route: "api", storage_rule: "may_store_text", terms_url: "https://example.com/terms", terms_checked: "2026-12-01" }));
  await withRole(db, "pipeline", async () => {
    const { rows: [run] } = await db.query<{ id: string }>("select id from tracker.run where kind = 'automatic'");
    mkdirSync(join(folder, "documents/sec-edgar"), { recursive: true });
    for (const [i, [title, words]] of ([["Dell, form 10-Q filed 2027-01-03", text], ["Dell, form 8-K filed 2027-01-09: First plan", text], ["Dell, form 8-K filed 2027-01-20: Other news", text], ["Oracle, form 10-Q filed 2027-01-03", "It mentions AI once."]] as const).entries()) {
      writeFileSync(join(folder, "documents/sec-edgar", `c${i}.txt`), `${words} ${i}`);
      await add(db, "document", { source_id: "sec-edgar", run_id: run!.id, title, url: `https://www.sec.gov/${i}`, published: "2027-01-03", fingerprint: `c${i}` });
    }
  });
  const platform = pretend(brain());
  await withRole(db, "pipeline", () => research(db, MONTH, { ...setup(platform), scores: false }));
  const { rows } = await withRole(db, "pipeline", () => db.query<{ title: string; read_state: string }>("select title, read_state::text from tracker.document where source_id = 'sec-edgar' order by id"));
  assert.equal(rows.filter((r) => r.title.startsWith("Dell") && r.read_state === "read").length, 2, "at most two for one company");
  assert.equal(rows.find((r) => r.title.startsWith("Oracle"))!.read_state, "unread", "no approved phrase, no place, and nothing lost");
  const shown = platform.started.filter((x) => x.job.agent === "sorter").map((x) => x.job.message).join();
  assert.ok(!shown.includes("Oracle"));
});

test("sentences are split without breaking figures", () => {
  assert.deepEqual(sentences("Cost fell by 14.5 percent. It was measured! {{evidence:E-0001.figure}} more came. Fine"), ["Cost fell by 14.5 percent.", "It was measured!", "{{evidence:E-0001.figure}} more came.", "Fine"]);
});
