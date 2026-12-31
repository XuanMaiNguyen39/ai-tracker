// The desk's four steps in the database: what each one does, and what it refuses. The clock is set by the test.
import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { connect } from "../db/connect.ts";
import { migrate, type Db } from "../db/migrate.ts";
import { addDeskSample, loadSample } from "../db/sample.ts";
import { workOut } from "../src/lib/work-out.ts";

let db: Db, close: () => Promise<void>;
const all = async (sql: string, values?: unknown[]) => (await db.query<any>(sql, values)).rows;
const one = async (sql: string, values?: unknown[]) => (await all(sql, values))[0];
let n = 0;
/** One step as the website takes it: the desk's role only, all or nothing. */
async function desk<T = any[]>(work: string | (() => Promise<T>), values?: unknown[]): Promise<T> {
  const point = `step${++n}`;
  await db.exec(`savepoint ${point}; set local role desk`);
  try {
    const result = typeof work === "string" ? ((await all(work, values)) as T) : await work();
    await db.exec("reset role; set constraints all immediate; set constraints all deferred");
    return result;
  } catch (error) { await db.exec(`rollback to ${point}`); throw error; }
}
const clock = (at: string) => db.exec(`create or replace function tracker.clock() returns timestamptz language sql stable return '${at}'::timestamptz`);
const note = (how: string, more: (string | null)[] = [null, null, null, null, null, null], id = "example-firm-a") => desk("select desk.save_note($1, $2, $3, $4::date, $5, $6, $7, $8)", [id, how, ...more]);
const FULL = ["Example outlook", "2026-12-10", "My own words", "A survey of 100", "It shows a trend", "An exact quote"];

before(async () => {
  ({ db, close } = await connect());
  await migrate(db);
  await loadSample(db);
  await addDeskSample(db);
  await db.query("update tracker.run set state = 'finished' where covers_month = '2026-12-01'");
});
beforeEach(async () => { await db.exec("begin"); await clock("2027-01-02T09:00+13"); });
afterEach(() => db.exec("rollback"));
after(() => close());

test("starting twice makes one run", async () => {
  const { n: had } = await one("select count(*)::int as n from tracker.run where id = '2026-12:reading'");
  const first = (await desk("select desk.start_month() as made"))[0].made, second = (await desk("select desk.start_month() as made"))[0].made;
  assert.deepEqual([first, second], [had === 0, false]);
  assert.equal((await one("select count(*)::int as n from tracker.run where id = '2026-12:reading'")).n, 1);
});

test("a draft may be half done, a saved note may not, and the quote never reaches the agents", async () => {
  await db.exec("delete from tracker.reading_note where false");
  await desk("select desk.start_month()");
  const target = (await desk("select id from desk.reading where saved_at is null order by reading_order limit 1"))[0]?.id;
  if (!target) return assert.fail("the sample needs a source still to read");
  await note("draft", ["Half a note", null, null, null, null, "An exact quote"], target);
  const pipeline = async (sql: string) => { await db.exec("savepoint p; set local role pipeline"); try { return await all(sql); } finally { await db.exec("rollback to p"); } };
  assert.equal((await pipeline(`select from tracker.reading_note where run_id = '2026-12:reading' and source_id = '${target}'`)).length, 0, "agents' code cannot see a draft");
  await assert.rejects(note("note", ["Half a note", null, "x", null, null, null], target), /every part/);
  await assert.rejects(note("note", ["T", "2027-03-01", "a", "b", "c", null], target), /future/);
  await note("note", FULL, target);
  const [seen] = await pipeline(`select to_jsonb(n)::text as words from tracker.reading_note n where run_id = '2026-12:reading' and source_id = '${target}'`);
  assert.ok(seen.words.includes("My own words") && !seen.words.includes("An exact quote"));
  await assert.rejects(pipeline("select from tracker.reading_quote"), /permission denied/);
  await assert.rejects(pipeline("select from desk.quotes"), /permission denied/);
  assert.equal((await desk("select quote from desk.quotes where id = $1", [target]))[0].quote, "An exact quote");
  await note("skipped", undefined, target);
  assert.equal((await desk("select skipped from desk.reading where id = $1", [target]))[0].skipped, true);
  await assert.rejects(note("note", FULL, "example-research"), /not on this month/);
});

/** Takes one signal out or puts it back, and works the chance out again, as the website does. */
const change = (sql: string, values: unknown[]) => desk(async () => {
  const [{ claim }] = await all(sql, values);
  const [result] = await workOut(all, "desk", "2026-12-01", [claim]);
  await db.query("select desk.save_outlook($1, $2, $3)", [claim, result!.version, JSON.stringify(result!.step)]);
  return claim as string;
});

test("taking a signal out recalculates the chance, and putting it back gives the same chance as before", async () => {
  const row = (await desk("select * from desk.chances order by id")).find((c: any) => c.signals?.some((s: any) => s.applied && s.applied !== 1));
  const signal = row.signals.find((s: any) => s.applied && s.applied !== 1).id;
  const now = async () => (await one("select after from tracker.outlook where claim_id = $1 and issue_id = '2026-12-01'", [row.claim]))?.after;
  await assert.rejects(change("select desk.take_out($1, $2) as claim", [signal, " "]), /Give a reason/);
  await change("select desk.take_out($1, $2) as claim", [signal, "The sample is weak"]);
  const without = await now();
  assert.notEqual(without, row.after);
  assert.equal((await one("select removed_reason from tracker.signal where id = $1", [signal])).removed_reason, "The sample is weak");
  await assert.rejects(change("select desk.take_out($1, 'again') as claim", [signal]), /no such signal/);
  await change("select desk.put_back($1) as claim", [signal]);
  assert.equal(await now(), row.after);
});

test("nobody can type a chance", async () => {
  const row = (await desk("select * from desk.chances order by id")).find((c: any) => c.signals?.some((s: any) => s.applied && s.applied !== 1));
  const signal = row.signals.find((s: any) => s.applied && s.applied !== 1).id;
  const typed = (edit: (step: any) => void) => desk(async () => {
    const [{ claim }] = await all("select desk.take_out($1, 'x') as claim", [signal]);
    const [result] = await workOut(all, "desk", "2026-12-01", [claim]);
    edit(result!.step);
    await db.query("select desk.save_outlook($1, $2, $3)", [claim, result!.version, JSON.stringify(result!.step)]);
  });
  await assert.rejects(typed((s) => { s.after = 0.9; }), /does not follow/);
  await assert.rejects(typed((s) => { s.effects = [{ origin: "1", signal: null, why: "new", factor: 3, applied: 3 }]; s.after = 1 / (1 + (1 - s.before) / s.before / 3); s.high = 0.95; }), /no signal behind it/);
  await assert.rejects(typed((s) => { s.effects = [{ origin: "1", signal: String(signal), why: "new", factor: 2, applied: 2 }]; s.after = 1 / (1 + (1 - s.before) / s.before / 2); s.high = 0.95; }), /does not count/);
  await assert.rejects(typed((s) => { s.effects = [{ origin: "1", signal: null, why: "taken back", factor: 50, applied: 50 }]; }), /more than one month/);
  await assert.rejects(desk("select desk.save_outlook($1, 'v1', '{}')", [row.claim]), /Take a signal out/);
  for (const sql of ["update desk.chances set after = 0.9", "insert into tracker.outlook default values", "update tracker.outlook set after = 0.9"]) await assert.rejects(desk(sql), /permission denied|cannot (update|insert)/, sql);
});

test("accept, lower and reject a signal, each with its rule", async () => {
  const list = await desk("select * from desk.signals where level is not null order by id");
  const judge = (id: string, decision: string, reason: string | null = null, to: string | null = null) => desk("select desk.judge($1, $2, $3, $4) as claim", [id, decision, reason, to]);
  const high = list.find((s: any) => s.level === "act_now" || s.level === "look_closer");
  await assert.rejects(judge(high.id, "lowered", null, "watch"), /Give a reason/);
  await assert.rejects(judge(high.id, "lowered", "Weak", "act_now"), /lower label/);
  await judge(high.id, "lowered", "Weak sample", "low_priority");
  const rating = await one("select r.final_level::text as level, r.level::text as first, r.override_reason, i.review_state::text from tracker.item i join tracker.item_rating r on r.id = i.current_rating_id where i.id = $1", [high.id]);
  assert.deepEqual([rating.level, rating.first, rating.override_reason, rating.review_state], ["low_priority", high.level, "Weak sample", "lowered"]);
  await assert.rejects(judge(high.id, "accepted"), /already decided/);
  const { id } = await one("select e.item_id as id from tracker.signal s join tracker.evidence e on (e.id, e.revision) = (s.evidence_id, s.evidence_revision) join tracker.item i on i.id = e.item_id where s.issue_id = '2026-12-01' and i.review_state = 'not_yet_reviewed' and i.status = 'live' and i.id <> $1 limit 1", [high.id]);
  await assert.rejects(judge(id, "rejected"), /Give a reason/);
  const claims = await judge(id, "rejected", "Not real news");
  assert.ok(claims.length > 0, "the themes it moved are named, so they are worked out again");
  assert.equal((await all("select from tracker.outlook where claim_id = $1 and issue_id = '2026-12-01'", [claims[0].claim])).length, 0);
});

test("theme changes wait for the owner, and twelve is the most", async () => {
  const [joined, merged, left] = await desk("select * from desk.proposals order by id");
  const state = async () => { const r = await one("select tracker.themes_followed() as followed, (select count(*)::int from tracker.theme where state = 'retired') as retired"); return `${r.followed} followed, ${r.retired} retired`; };
  assert.equal(await state(), "6 followed, 0 retired");
  const decide = (id: number, yes: boolean) => desk("select desk.decide_theme($1, $2)", [id, yes]);
  await decide(joined.id, false);
  assert.equal(await state(), "6 followed, 0 retired", "not yet changes nothing");
  await decide(joined.id, true);
  await decide(left.id, true);
  await decide(merged.id, true);
  assert.equal(await state(), "5 followed, 2 retired");
  await assert.rejects(decide(left.id, true), /already decided/);
  assert.equal((await one("select count(*)::int as n from tracker.theme_change where decided_by = 'owner' and month = '2026-12-01'")).n, 3);
});

test("a thirteenth theme needs one to leave first", async () => {
  const [{ id }] = await desk("select id from desk.proposals where kind = 'joined'");
  for (let i = 0; i < 6; i++) {
    const theme = await one("insert into tracker.theme (area_id, name, short_name, meaning, joined_because, reader_question) values ('people', 'x', 'x', 'x', 'x', 'x') returning id");
    await db.query("insert into tracker.claim (theme_id, wording, in_plain_words, deciding_reading, threshold, decided_by, ends_on, starts_on, starting_outlook, starting_reasons, published_at) values ($1, 'x', 'x', 'x', 'x', 'x', '2027-12-31', '2026-12-01', 0.5, 'x', now())", [theme.id]);
  }
  await assert.rejects(desk("select desk.decide_theme($1, true)", [id]), /Twelve themes is the most/);
});

test("new finds follow their terms", async () => {
  const [unclear, barred] = await desk("select * from desk.finds where decision = 'waiting' and url like 'https://find%' order by id");
  const decide = (id: number, choice: string) => desk("select desk.decide_find($1, $2)", [id, choice]);
  await assert.rejects(decide(barred.id, "follow"), /do not allow/);
  await assert.rejects(decide(barred.id, "read_once"), /do not allow/);
  await decide(barred.id, "owner_reads");
  assert.equal((await one("select lane from tracker.source where publisher = $1", [barred.publisher])).lane, "person_only");
  assert.ok((await desk("select id from desk.reading")).some((r: any) => r.id === "example-publisher-2"));
  await decide(unclear.id, "follow");
  const made = await one("select lane, clearance, cleared_by, allowed_hosts from tracker.source where publisher = $1", [unclear.publisher]);
  assert.deepEqual([made.lane, made.clearance, made.cleared_by, made.allowed_hosts], ["ask_first", "cleared", "The owner", ["find1.example.com"]]);
  await assert.rejects(decide(unclear.id, "dismissed"), /already decided/);

  await desk("select desk.add_link('https://blog.example.net/post', 'A link I liked')");
  const [mine] = await desk("select * from desk.finds where url = 'https://blog.example.net/post'");
  assert.deepEqual([mine.decision, mine.terms_result], ["waiting", null]);
  await assert.rejects(decide(mine.id, "follow"), /have to be checked/);
  for (const bad of ["not a link", "javascript:alert(1)", "https://user@evil"]) await assert.rejects(desk("select desk.add_link($1, 'x')", [bad]), /look like a link/, bad);
  await assert.rejects(desk("select desk.add_link('https://blog.example.net/post', 'again')"), /here already/);
  await desk("select desk.pause_adding(true)");
  assert.equal((await desk("select adding_paused from desk.month"))[0].adding_paused, true);
});

test("a source can be stopped, checked, and cleared only with written permission", async () => {
  const mark = (id: string, what: string) => desk("select desk.mark_source($1, $2)", [id, what]);
  const get = (id: string) => one("select * from desk.sources where id = $1", [id]);
  await mark("example-vendor", "stop"); assert.ok((await get("example-vendor")).stopped_on);
  await mark("example-vendor", "resume"); assert.equal((await get("example-vendor")).stopped_on, null);
  await mark("example-vendor", "terms_changed"); assert.equal((await get("example-vendor")).terms_changed, true);
  await mark("example-vendor", "terms_same");
  assert.deepEqual([(await get("example-vendor")).terms_changed, (await get("example-vendor")).terms_checked, (await get("example-vendor")).check_by], [false, "2027-01-02", "2027-04-04"]);
  await assert.rejects(mark("example-vendor", "withdraw"), /cannot be done/);
  const clear = (id: string, ...rest: (string | null)[]) => desk("select desk.clear_source($1, $2, $3::date, $4)", [id, ...rest]);
  await assert.rejects(clear("example-firm-b", "A person", "2026-12-20", "News"), /always stays with you/);
  await assert.rejects(clear("example-firm-a", "A person", "2026-12-20", ""), /all three/);
  await clear("example-firm-a", "A person, Head of News", "2026-12-20", "Its news page, monthly");
  assert.deepEqual([(await get("example-firm-a")).how, (await get("example-firm-a")).permission_by], ["start", "A person, Head of News"]);
  await mark("example-firm-a", "withdraw");
  assert.deepEqual([(await get("example-firm-a")).how, (await get("example-firm-a")).permission_by], ["you", null]);
});

test("unread documents carry over only when the owner adds them", async () => {
  const docs = await desk("select * from desk.unread order by id");
  assert.deepEqual(docs.map((d: any) => d.added), [false, false, false, false]);
  await desk("select desk.carry($1, true)", [docs[0].id]);
  assert.equal((await one("select carried_to::text from tracker.document where id = $1", [docs[0].id])).carried_to, "2027-01-01");
  await desk("select desk.carry($1, false)", [docs[0].id]);
  assert.equal((await one("select carried_to from tracker.document where id = $1", [docs[0].id])).carried_to, null);
});

test("the month closes by itself on day 8 at 18:00 New Zealand time, and lists what was not read", async () => {
  await desk("select desk.start_month()");
  await clock("2027-01-08T17:59+13");
  assert.equal((await desk("select desk.close_what_is_due() as n"))[0].n, 0);
  await clock("2027-01-08T18:00+13");
  await assert.rejects(desk("select desk.pause_adding(true), desk.start_month()"), /already finished/, "nothing more is added to it");
  assert.equal((await desk("select desk.close_what_is_due() as n"))[0].n, 1);
  assert.equal((await desk("select desk.close_what_is_due() as n"))[0].n, 0);
  const issue = await one("select frozen_at, sources_not_read from tracker.issue where month = '2026-12-01'");
  assert.ok(issue.frozen_at);
  const unread = (await all("select s.publisher from tracker.source s where tracker.is_due(s, '2026-12-01') and not exists (select from tracker.reading_note n where n.source_id = s.id and n.run_id = '2026-12:reading' and not n.draft and not n.skipped)")).map((r) => r.publisher);
  for (const p of unread) assert.ok(issue.sources_not_read.some((x: any) => x.publisher === p), p);
  assert.equal((await desk("select month from desk.month"))[0].month, "2027-01-01", "the desk moves on to the next month");
});
