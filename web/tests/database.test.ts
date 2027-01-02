// Tries to break each database rule. Runs on a throwaway Postgres inside this process,
// or on a real empty one when TEST_DATABASE_URL is set (GitHub does both).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { connect } from "../db/connect.ts";
import { migrate, type Db } from "../db/migrate.ts";
import { addMoves } from "../db/radar.ts";
import { addCases } from "../db/themes.ts";
import { loadSample } from "../db/sample.ts";
import { EVIDENCE_KINDS, READERS, TOPICS } from "../src/lib/records.ts";
import { LABELS, QUESTIONS, score, VERSION_1 } from "../src/lib/scoring.ts";

let db: Db;
let close: () => Promise<void>;
before(async () => {
  ({ db, close } = await connect(process.env.TEST_DATABASE_URL));
  await migrate(db);
  await db.exec("grant owner, pipeline, reader, public_reader to current_user"); // so the tests can act as each role
  await loadSample(db);
});
after(() => close());

const all = async (sql: string, values?: unknown[]): Promise<any[]> => (await db.query(sql, values)).rows;
const one = async (sql: string, values?: unknown[]): Promise<any> => (await all(sql, values))[0];

/** Runs the steps as one role, finishes the checks that wait for the end, then undoes everything. */
async function as<T>(role: string, steps: () => Promise<T>): Promise<T> {
  await db.exec(`begin; set local role ${role}; set local search_path = tracker`);
  try {
    const result = await steps();
    await db.exec("set constraints all immediate");
    return result;
  } finally {
    await db.exec("rollback");
  }
}
const allowed = (role: string, sql: string, values?: unknown[]) => as(role, () => all(sql, values));
const refused = (role: string, sql: string, why: RegExp, values?: unknown[]) => assert.rejects(allowed(role, sql, values), why, `${role}: ${sql}`);

const DENIED = /permission denied/;
const item = (name: string) => `(select id from tracker.item where short_name = '${name}')`;

// Adds a score with evidence for all five levels, copying the latest one and changing some fields.
async function addScore(role: string, name: string, changes: Record<string, string>, evidenceKind?: string) {
  const fields = ["item_id", "run_id", "scoring_version", "scored_by", "agent_version", "model", ...QUESTIONS, ...QUESTIONS.map((q) => `${q}_reason`), "points", "label", "blind_pair_id", "held_reason", "label_override", "override_reason"];
  return as(role, async () => {
    const row = await one(`insert into score (${fields.join(", ")}) select ${fields.map((f) => changes[f] ?? `s.${f}`).join(", ")}
      from score s join item i on i.current_score_id = s.id where i.short_name = $1 returning id, final_label::text as label`, [name]);
    await db.query(`insert into score_evidence select $1, q, e.id, e.revision from evidence e, unnest(enum_range(null::question)) q
      where e.item_id = ${item(name)} and ($2::text is null or e.kind::text = $2)`, [row.id, evidenceKind ?? null]);
    return row;
  });
}

test("the code and the database agree on version 1, labels and lists", async () => {
  const v1 = await one("select weights, limits from tracker.scoring_version where id = 'v1'");
  assert.deepEqual(v1.weights, VERSION_1.weights);
  assert.deepEqual(v1.limits, VERSION_1.limits);
  const list = async (type: string) => (await one(`select enum_range(null::tracker.${type})::text[] as v`)).v;
  assert.deepEqual(await list("label"), [...LABELS]);
  assert.deepEqual(await list("question"), [...QUESTIONS]);
  assert.deepEqual(await list("topic"), [...TOPICS]);
  assert.deepEqual(await list("audience"), [...READERS]);
  assert.deepEqual(await list("evidence_kind"), [...EVIDENCE_KINDS]);
  const scores = await all("select s.*, points::float as exact from tracker.score s where held_reason is null");
  assert.ok(scores.length >= 9);
  for (const row of scores) assert.deepEqual([score(row, VERSION_1).points, score(row, VERSION_1).label], [row.exact, row.label]);
});

test("running the migrations again changes nothing", async () => assert.deepEqual(await migrate(db), []));

test("a month has one automatic, one one-click and one reading run", async () => {
  await refused("pipeline", "insert into run (kind, covers_month, cap_cents) values ('automatic', '2026-12-01', 1)", /duplicate key/);
  const [run] = await allowed("pipeline", "insert into run (kind, covers_month, cap_cents) values ('automatic', '2027-01-01', 1) returning id");
  assert.equal(run.id, "2027-01:open");
  await refused("pipeline", "insert into run (kind, covers_month, cap_cents) values ('reading', '2027-01-15', 1)", /is_month|covers_month/);
  await allowed("pipeline", "insert into run (kind, covers_month, started_on, cap_cents) values ('alert', '2027-01-01', '2027-01-05', 1), ('alert', '2027-01-01', '2027-01-06', 1)");
  await refused("pipeline", "insert into run (kind, covers_month, started_on, cap_cents) values ('search', '2027-01-01', '2027-01-05', 1), ('search', '2027-01-01', '2027-01-06', 1)", /duplicate key/);
});

test("a label can be lowered by the owner with a reason, and never raised", async () => {
  const owner = { scored_by: "'owner'", agent_version: "null", model: "null" };
  assert.equal((await addScore("owner", "Coding helpers", { ...owner, label_override: "'Watch'", override_reason: "'Weak sample'" })).label, "Watch");
  await assert.rejects(addScore("owner", "Coding helpers", { ...owner, label_override: "'Gold'", override_reason: "'I like it'" }), /override_only_lowers/);
  await assert.rejects(addScore("owner", "Coding helpers", { ...owner, label_override: "'Promising'", override_reason: "'Same'" }), /override_only_lowers/);
  await assert.rejects(addScore("owner", "Coding helpers", { ...owner, label_override: "'Watch'" }), /override_needs_a_reason/);
  await assert.rejects(addScore("owner", "Coding helpers", { ...owner, label_override: "'Watch'", override_reason: "'  '" }), /override_needs_a_reason/);
  await assert.rejects(addScore("pipeline", "Coding helpers", { label_override: "'Watch'", override_reason: "'x'" }), /only_the_owner_overrides/);
  await assert.rejects(addScore("pipeline", "Coding helpers", owner), /Only the owner/);
});

test("a score needs every reason, evidence for every level, and a blind pair for Gold", async () => {
  assert.equal((await addScore("pipeline", "Claims automation", {})).label, "Gold");
  await assert.rejects(addScore("pipeline", "Claims automation", { blind_pair_id: "null" }), /gold_needs_a_blind_pair/);
  await assert.rejects(addScore("pipeline", "Claims automation", { blind_pair_id: "s.id" }), /must be a blind score/);
  await assert.rejects(addScore("pipeline", "Claims automation", { held_reason: "'Held'" }), /a_held_score_is_not_gold/);
  await assert.rejects(addScore("pipeline", "Claims automation", { scale_reason: "''" }), /scale_reason/);
  await assert.rejects(addScore("pipeline", "Claims automation", { proof: "5" }), /proof/);
  await assert.rejects(addScore("pipeline", "Claims automation", { model: "null" }), /agent_scores_name_the_agent/);
  await assert.rejects(addScore("pipeline", "Claims automation", {}, "law"), /evidence for each of its five levels/); // no such evidence, so no links
  await assert.rejects(addScore("pipeline", "Seed round for test tool", { result: "1" }), /never raise Result/); // rests on funding alone
  await refused("pipeline", `insert into score_evidence select current_score_id, 'proof', e.id, e.revision from item, evidence e where short_name = 'Coding helpers' and e.item_id = ${item("Agent platform")}`, /same item/);
});

test("history cannot be edited or deleted, whoever asks", async () => {
  for (const table of ["evidence", "score", "score_evidence", "issue_record", "correction", "call"]) {
    for (const role of ["owner", "pipeline"]) await refused(role, `delete from ${table}`, DENIED);
    await refused("migrator", `delete from ${table}`, /keeps its history|frozen/);
    await refused("migrator", `truncate ${table} cascade`, /keeps its history/);
  }
  await refused("migrator", "update evidence set figure = '99'", /keeps its history/);
  await refused("migrator", "update score set points = 99", /keeps its history/);
  await refused("migrator", "update issue_record set copy = '{}'", /keeps its history/);
  await refused("migrator", `update scoring_version set weights = '{}'`, /has been used/);
  await refused("pipeline", "update text_block set body = 'changed'", /never edited/);
});

test("a corrected figure becomes a new revision and reaches live pages, but not a frozen issue", async () => {
  await as("pipeline", async () => {
    const { id } = await one(`select id from evidence where item_id = ${item("Helpdesk assistants")}`);
    const copy = (revision: number, figure: string) => db.query(`insert into evidence (id, revision, item_id, source_id, run_id, document_id, finding, figure, unit, supporting_passage, url, published, checked, kind, direction, check_result)
      select id, $2, item_id, source_id, run_id, document_id, finding, $3, unit, supporting_passage, url, published, checked, kind, direction, check_result from evidence where id = $1 and revision = 1`, [id, revision, figure]);
    await copy(2, "15");
    assert.equal((await one("select figure from pilot.evidence where id = $1", [id])).figure, "15");
    assert.equal((await one("select copy ->> 'figure' as figure from pilot.issue_records where issue_id = '2026-10-01' and record_id = $1", [id])).figure, "14");
    await assert.rejects(copy(4, "16"), /follows the one before/);
  }).catch((error) => { if (!/current transaction is aborted/.test(error.message)) throw error; });
});

test("a frozen issue does not change when a live item changes", async () => {
  const frozen = () => one("select md5(string_agg(copy::text, '' order by record_type, record_id)) as v, count(*)::int as n from issue_record where issue_id = '2026-10-01'");
  await as("pipeline", async () => {
    const was = await frozen();
    assert.ok(was.n > 30);
    await db.exec("update item set title = 'Changed later'");
    assert.deepEqual(await frozen(), was);
  });
  await refused("pipeline", "update issue set sources_not_read = '[]' where month = '2026-10-01'", /frozen one never changes/);
  await refused("pipeline", "select freeze_issue('2026-10-01')", /is frozen/);
  await refused("pipeline", "insert into issue_record values ('2026-10-01', 'item', 'ITEM-9999', false, '{}')", /is frozen/);
  await allowed("pipeline", "select freeze_issue('2026-12-01')");
  await refused("owner", "insert into correction (issue_id, record_type, record_id, original, replacement, reason, made_on) select issue_id, record_type, record_id, 'a', 'b', '', '2026-12-30' from issue_record limit 1", /reason/);
  await refused("owner", "insert into correction (issue_id, record_type, record_id, original, replacement, reason) select issue_id, record_type, record_id, 'a', 'b', 'c' from issue_record limit 1", /made_on/);
});

test("an item needs its fields and a source to be Listed, and a score, evidence and texts to be Live", async () => {
  const waiting = "(select id from item where title = 'A link waiting to be checked')";
  await refused("pipeline", `update item set status = 'listed' where id = ${waiting}`, /missing a field/);
  await refused("pipeline", `insert into item (run_id, status, short_name, title, event_date, organisation, topic, whats_new, action, action_reader, start_up, listing_checked_at)
    select run_id, 'listed', 'No source', title, event_date, organisation, topic, whats_new, action, action_reader, start_up, listing_checked_at from item where short_name = 'Voice agent'`, /needs a source/);
  await refused("pipeline", `update item set status = 'live' where short_name = 'Voice agent'`, /needs a score and evidence/);
  await refused("pipeline", `update item set current_score_id = (select current_score_id from item where short_name = 'Coding helpers') where short_name = 'Voice agent'`, /current_score_is_its_own/);
  await refused("pipeline", `update item set whats_new = repeat('word ', 61) where short_name = 'Voice agent'`, /whats_new/);
  await refused("pipeline", `update item set caution = true where short_name = 'Voice agent'`, /caution_needs_a_reason/);
  await refused("pipeline", `update item set whats_new = 'Up {{evidence:E-9999.figure}} percent' where short_name = 'Voice agent'`, /No record has this figure/);
});

test("only the owner reviews, clears, decides and changes settings", async () => {
  await allowed("owner", "update item set review_state = 'accepted'");
  await refused("pipeline", "update item set review_state = 'accepted'", /Only the owner reviews/);
  await refused("pipeline", "update idea set review_state = 'accepted'", /Only the owner reviews/);
  await as("owner", async () => { await db.exec("update item set status = 'rejected' where short_name = 'Voice agent'"); await db.exec("update item set status = 'listed' where short_name = 'Voice agent'"); });
  await refused("pipeline", "update source set clearance = 'withdrawn', cleared_by = null where id = 'example-vendor'", /Only the owner/);
  await refused("pipeline", "update source set lane = 'open' where id = 'example-firm-a'", /Only the owner/);
  await allowed("pipeline", "update source set terms_checked = '2026-12-30'");
  await refused("pipeline", "update lead set decision = 'read_once', decided_by = 'owner', decided_on = '2026-12-30'", /Only the owner/);
  await refused("pipeline", "update setting set value = 'false'", DENIED);
  await refused("pipeline", "insert into scoring_version select 'v2', weights, limits, level_wording, active_from from scoring_version", DENIED);
  await allowed("owner", "update setting set value = 'true' where name = 'auto_add_paused'");
});

test("a source cannot be cleared without a name, a date and a basis", async () => {
  for (const empty of ["cleared_by", "cleared_on", "basis"]) await refused("owner", `update source set ${empty} = null where id = 'example-vendor'`, /clearance_needs_name_date_basis/);
  await refused("owner", "update source set basis = ' ' where id = 'example-vendor'", /clearance_needs_name_date_basis/);
  await allowed("owner", "update source set clearance = 'withdrawn' where id = 'example-vendor'");
  await refused("owner", "update source set clearance = 'cleared', cleared_by = 'x', cleared_on = '2026-12-30', basis = 'x' where id = 'example-firm-a'", /only_ask_first_is_cleared/);
  await refused("owner", "update source set allowed_hosts = '{northwind.example.com}' where id = 'example-firm-a'", /person_only_is_read_by_the_owner/);
});

test("the pipeline adds a new publisher only when its terms clearly allow it", async () => {
  const lead = (result: string, clause: string, passed = true) => `insert into lead (run_id, title, publisher, url, reason, terms_result, terms_clause, test_passed) select id, 'Report', 'New Publisher', 'https://new.example.com', 'Own data', ${result}, ${clause}, ${passed} from run where kind = 'search'`;
  const source = `insert into source (id, name, publisher, publisher_view, url, lane, route, clearance, cleared_by, cleared_on, basis, found_by, new_until)
    values ('new', 'New', 'New Publisher', 'vendor', 'https://new.example.com', 'ask_first', 'single_page', 'cleared', 'Standing approval', '2026-12-30', 'Machines may read this', 'scout', '2027-01-30')`;
  const add = (role: string, ...steps: string[]) => as(role, async () => { for (const step of steps) await db.exec(step); });
  await add("pipeline", lead("'allowed'", "'Machines may read this'"), source);
  await assert.rejects(add("pipeline", source), /clearly allow/);
  await assert.rejects(add("pipeline", lead("'unclear'", "'Machines may read this'"), source), /clearly allow/);
  await assert.rejects(add("pipeline", lead("'barred'", "'Machines may read this'"), source), /clearly allow/);
  await assert.rejects(add("pipeline", lead("'allowed'", "'Another clause'"), source), /clearly allow/);
  await assert.rejects(add("pipeline", lead("'allowed'", "'Machines may read this'", false), source), /clearly allow/);
  await assert.rejects(add("pipeline", lead("'allowed'", "null")), /allowed_needs_a_clause/);
  await assert.rejects(add("pipeline", "reset role; update tracker.setting set value = 'true' where name = 'auto_add_paused'; set local role pipeline", lead("'allowed'", "'Machines may read this'"), source), /clearly allow/);
});

test("nothing from a Person-only source is stored as a document or passage, and links follow the rule", async () => {
  const doc = (source: string, more = "") => `insert into document (source_id, run_id, title, url, fingerprint${more && ", stored_copy, expires_at"}) values ('${source}', '2026-12:open', 'x', 'https://x.example.com', 'new'${more})`;
  await refused("pipeline", doc("example-firm-a"), /not read by software/);
  await allowed("pipeline", doc("example-research", ", 'copies/1', now() + interval '12 months'"));
  await refused("pipeline", doc("example-research", ", 'copies/1', now() + interval '14 months'"), /a_copy_has_an_end_date/);
  await refused("pipeline", doc("example-research", ", 'copies/1', null"), /a_copy_has_an_end_date/);
  await refused("pipeline", doc("example-vendor", ", 'copies/1', now() + interval '1 month'"), /does not allow its text/);
  const evidence = (changes: Record<string, string>) => {
    const fields = ["item_id", "source_id", "run_id", "document_id", "reading_note_id", "finding", "figure", "supporting_passage", "url", "published", "checked", "kind", "direction", "check_result"];
    return `insert into evidence (${fields}) select ${fields.map((f) => changes[f] ?? f)} from evidence where item_id = ${item("Contract review")}`;
  };
  await allowed("pipeline", evidence({}));
  await refused("pipeline", evidence({ supporting_passage: "'copied words'" }), /no stored passage/);
  await refused("pipeline", evidence({ reading_note_id: "null" }), /Person-only source gives notes|from_a_document_or_a_note/);
  await refused("pipeline", evidence({ source_id: "'example-research'" }), /Person-only source gives notes/);
  await refused("pipeline", `insert into item_source select id, 'example-firm-b', 'https://fabrikam.example.com/report' from item where short_name = 'Voice agent'`, /link rule/);
  await allowed("pipeline", `insert into item_source select id, 'example-firm-b', 'https://fabrikam.example.com/' from item where short_name = 'Voice agent'`);
});

test("a find is not read until its terms allow it or the owner decides", async () => {
  const read = "insert into document (source_id, run_id, lead_id, title, url, fingerprint) select 'example-platform', '2026-12:open', id, 'x', url, 'find' from lead";
  await refused("pipeline", read, /may not be read/);
  await as("owner", async () => { await db.exec("update lead set decision = 'read_once', decided_by = 'owner', decided_on = '2026-12-30'"); await db.exec(read); });
  await refused("owner", "update lead set decision = 'added', decided_by = 'rule', decided_on = '2026-12-30'", /the_rule_only_adds/);
});

test("texts go live only when checked, with real figures and enough behind them", async () => {
  const advice = (body: string, checked = "now()") => `insert into reader_advice (issue_id, run_id, reader, body, claims_checked_at, live_at) values ('2026-12-01', '2026-12:open', 'student', '${body}', ${checked}, now()) returning id`;
  const withBasis = (body: string, count: number, checked?: string) => as("pipeline", async () => {
    const { id } = await one(advice(body, checked));
    await db.query("insert into basis (advice_id, item_id) select $1, id from item where status = 'live' order by id limit $2", [id, count]);
  });
  await withBasis("Learn to measure", 2);
  await assert.rejects(withBasis("Learn to measure", 1), /needs at least 2/);
  await assert.rejects(withBasis("Learn to measure", 2, "null"), /checked_before_live/);
  await assert.rejects(withBasis("It rose {{evidence:E-9999.figure}} percent", 2), /No record has this figure/);
  await assert.rejects(withBasis("It rose {{evidence:E-0001}} percent", 2), /No record has this figure/);
  await refused("pipeline", `insert into text_block (item_id, run_id, kind, body, live_at) values (${item("Coding helpers")}, '2026-12:open', 'headline', 'x', now())`, /checked_before_live/);
  await refused("pipeline", `insert into idea (issue_id, run_id, kind, field, title, problem, who_pays, why_now, first_test, proves_it_wrong, claims_checked_at, live_at)
    select issue_id, run_id, kind, field, title, problem, who_pays, why_now, first_test, proves_it_wrong, now(), now() from idea limit 1`, /needs at least 1/);
  await refused("pipeline", "update idea set first_test = ''", /first_test/);
  await refused("pipeline", "update report_finding set data_covered = null where about_itself", /says_what_the_data_covers/);
  await refused("pipeline", "insert into topic_reading (issue_id, run_id, topic, where_it_stands, missing_proof) values ('2026-12-01', '2026-12:open', 'software_it', 'x', 'x')", /duplicate key/);
});

test("alerts for laws are never held back, and an email is sent once", async () => {
  await refused("pipeline", "insert into alert (item_id, run_id, event, what_is_unknown, held_for_digest) select item_id, run_id, 'new_law', 'x', true from alert", /never_held/);
  await refused("pipeline", "insert into email_log (kind, unique_key) values ('reminder', 'a'), ('reminder', 'a')", /duplicate key/);
});

test("quotes stay with the owner, and the pipeline sees only saved notes", async () => {
  await as("owner", async () => {
    await db.exec("insert into reading_note (source_id, run_id, what_they_found) values ('example-firm-a', '2026-11:reading', 'half-written')");
    await db.exec("insert into reading_quote select max(id), 'word for word' from reading_note");
    assert.equal((await all("select * from reading_quote")).length, 1);
    await db.exec("set local role pipeline");
    assert.equal((await all("select * from reading_note where draft")).length, 0);
    assert.ok((await all("select * from reading_note")).length > 0);
    await assert.rejects(all("select * from reading_quote"), DENIED);
    await db.exec("rollback; begin");
  });
  await refused("owner", "insert into reading_note (source_id, run_id) values ('example-research', '2026-11:reading')", /only the owner reads/);
  await refused("owner", "insert into reading_note (source_id, run_id, draft, saved_at) values ('example-firm-a', '2026-11:reading', false, now())", /saved_note_is_complete/);
});

test("a reader role reaches views only, and sees no private field", async () => {
  const tables = (await all("select table_name from information_schema.tables where table_schema = 'tracker'")).map((t) => t.table_name);
  assert.equal(tables.length, 71);
  for (const role of ["reader", "public_reader"]) for (const table of tables) await refused(role, `select from tracker.${table}`, DENIED);
  for (const view of ["items", "sources"]) await refused("public_reader", `select from pilot.${view}`, DENIED);
  for (const role of ["reader", "public_reader"]) await refused(role, `insert into ${role === "reader" ? "pilot" : "public_site"}.finds (title) values ('x')`, /permission denied|cannot insert/);
  const fields = (await all("select column_name from information_schema.columns where table_schema in ('pilot', 'public_site')")).map((c) => c.column_name);
  for (const hidden of ["supporting_passage", "owner_note", "cleared_by", "cleared_on", "basis", "clearance", "quote", "reading_note_id", "terms_clause", "stored_copy"]) assert.ok(!fields.includes(hidden), hidden);
});

test("market moves are added once, readers see those not hidden, and the public set has none", async () => {
  const move = { side: "crm" as const, company: "Example CRM", what: "Changed a made-up price", why: "A made-up reason", publisher: "Example News", date: "1 December 2026", url: "https://moves.example.com/a" };
  assert.deepEqual([await addMoves(db, [move]), await addMoves(db, [move])], [1, 0]);
  assert.equal((await allowed("reader", "select company from pilot.market_moves where url = 'https://moves.example.com/a'")).length, 1);
  await db.query("update tracker.market_move set hidden = true where url = $1", [move.url]);
  assert.equal((await allowed("reader", "select company from pilot.market_moves where url = 'https://moves.example.com/a'")).length, 0);
  await refused("reader", "insert into tracker.market_move (side) values ('crm')", DENIED);
  await refused("public_reader", "select from pilot.market_moves", DENIED);
});

test("the public set shows nothing that rests on a Person-only source", async () => {
  const views = (await all("select table_name from information_schema.views where table_schema = 'public_site'")).map((v) => v.table_name);
  assert.equal(views.length, 17);
  const words = async (role: string, schema: string) => as(role, async () => {
    let text = "";
    for (const view of views) text += JSON.stringify(await all(`select * from ${schema}.${view}`));
    return text;
  });
  const ids = (await all(`select e.id from tracker.evidence e join tracker.source s on s.id = source_id where lane = 'person_only'
    union select f.id from tracker.report_finding f join tracker.source s on s.id = source_id where lane = 'person_only' union select ${item("Contract review")}`)).map((r) => r.id);
  assert.equal(ids.length, 4);
  const marks = [...ids, "Northwind", "Fabrikam", "northwind", "fabrikam", "example-firm"];
  const pilot = await words("reader", "pilot");
  const open = await words("public_reader", "public_site");
  for (const mark of marks) {
    assert.ok(pilot.includes(mark) || mark === "northwind", `the owner should see ${mark}`);
    assert.ok(!open.includes(mark), `a public reader must not see ${mark}`);
  }
  assert.ok(open.includes("Helpdesk assistants") && open.includes("Example Gateway"));
  for (const text of [pilot, open]) for (const secret of ["Made-up survey", "A made-up passage", "Example note from the owner", "Example written permission", "Example Owner"]) assert.ok(!text.includes(secret), secret);
});

test("on_map is worked out, and unscored and archived items stay in the calendar", async () => {
  const rows = await allowed("reader", "select short_name, status, label::text, on_map from pilot.items");
  const get = (name: string) => rows.find((r) => r.short_name === name)!;
  assert.deepEqual(get("Voice agent"), { short_name: "Voice agent", status: "listed", label: null, on_map: false });
  assert.equal(get("Seed round for test tool").on_map, true);
  assert.deepEqual([get("Finance chat tool").status, get("Finance chat tool").on_map], ["archived", false]);
  assert.equal(get("Contract review").label, "Promising"); // held: the blind score fell short of Gold
  assert.equal(rows.length, 13); // the candidate is not shown
});

test("an idea keeps its whole path: four ways of looking, a reason when it goes, and proof before it is a best guess", async () => {
  const path = (more: string) => `update idea_path set ${more} where id = (select min(id) from idea_path where outcome = 'kept' and timing = 'no_rush' and rank is null)`;
  await refused("pipeline", path("outcome = 'dropped'"), /a_dropped_idea_has_a_reason/);
  await refused("pipeline", path("outcome = 'dropped', reason = 'free_version', outcome_note = 'One exists'"), /a_free_version_has_its_link/);
  await refused("pipeline", path("outcome = 'merged', outcome_note = 'Joined'"), /a_merged_idea_names_the_other/);
  await refused("pipeline", path("does = null"), /a_kept_idea_is_shaped_and_weighed/);
  await refused("pipeline", path("timing = 'soon'"), /too_slow_is_worked_out/);
  await refused("pipeline", path("rank = 3, example_points = 0"), /a_best_guess_has_proof|duplicate key/);
  await assert.rejects(as("pipeline", async () => {
    await db.query("insert into idea_signal (issue_id, item_id, run_id, place, question) select issue_id, (select id from item where id not in (select item_id from idea_signal) limit 1), run_id, 5, 'What if?' from idea_signal limit 1");
    await db.query("set constraints all immediate");
  }), /each of the four ways/);
  await assert.rejects(as("pipeline", async () => {
    await db.query("select freeze_issue('2026-12-01')");
    await db.query("update idea_path set says = 'Changed after the month closed'");
  }), /never changes/);
  assert.equal((await allowed("reader", "select * from pilot.best_ideas")).length, 3);
});

test("a link between skills needs its own signal, theme and month, and a skill needs evidence", async () => {
  const link = (more: string) => `update skill_link set ${more} where id = (select min(id) from skill_link where skill_id is not null)`;
  await refused("pipeline", link("theme_id = (select id from theme t where not exists (select from item_theme where theme_id = t.id and item_id = skill_link.item_id) limit 1)"), /not tagged with that theme/);
  await refused("pipeline", link("skill_id = (select k.id from skill k where place is not null and not exists (select from skill_theme where skill_id = k.id and theme_id = skill_link.theme_id) limit 1)"), /another theme or month/);
  await refused("pipeline", link("evidence_id = (select id from evidence where item_id <> skill_link.item_id limit 1)"), /about another signal/);
  await refused("pipeline", "update human_skill set name = 'Changed by an agent'", DENIED);
  await refused("pipeline", "insert into ai_people_row (id, version, sort_order, area, ai_does, people_decide, disagreement) values ('ideas', 2, 5, 'a', 'b', 'c', 'd')", DENIED);
  await refused("owner", "update ai_people_row set people_decide = 'Everything'", /new version/);
  await assert.rejects(as("owner", async () => {
    await db.query("insert into ai_people_row (id, version, sort_order, area, ai_does, people_decide, disagreement) values ('ideas', 2, 5, 'a', 'b', 'c', 'd')");
    await db.query("set constraints all immediate");
  }), /at least one source/);
  await assert.rejects(as("pipeline", async () => {
    await db.query("insert into skill (issue_id, run_id, topic, name, what_was_found, first_step, place, practice) select issue_id, run_id, topic, 'No proof', 'x', 'x', 11, 'x' from skill where place is not null limit 1");
    await db.query("set constraints all immediate");
  }), /needs a theme and evidence/);
  await assert.rejects(as("pipeline", async () => {
    await db.query("select freeze_issue('2026-12-01')");
    await db.query("update skill_link set reason = 'Changed after the month closed'");
  }), /never changes/);
  const strengths = Object.fromEntries((await allowed("reader", "select name, strength from pilot.technical_skills")).map((s) => [s.name, s.strength]));
  assert.equal(strengths["Keep good records"] === "partly_proven", false); // one signal is never more than early
  assert.ok(!(await allowed("reader", "select name from pilot.certifications")).some((c) => c.name === "Example Closed Exam"));
});

test("a theme's page names its sources, keeps its past, and needs two sources for how widely it is used", async () => {
  const theme = "'TH-0001'", story = (use: string) => `insert into theme_story (theme_id, from_month, why_it_matters, change_our_mind, use_level, use_words) values (${theme}, '2027-01-01', 'why', 'mind', ${use}, 'words')`;
  await allowed("pipeline", story("null"));
  await refused("pipeline", story("'Common'"), /needs two independent sources/);
  await refused("pipeline", `insert into theme_story values (${theme}, '2027-01-01', repeat('word ', 61), 'mind', null, 'words')`, /check constraint/);
  await as("pipeline", async () => {
    await db.exec(story("'In use'"));
    await db.exec(`insert into theme_use_source values (${theme}, '2027-01-01', 'One', 'https://one.example.com'), (${theme}, '2027-01-01', 'Two', 'https://two.example.com')`);
  });
  await refused("pipeline", `insert into theme_example (theme_id, from_month, sort_order, kind, name, what, proof, source_name, source_date, source_url) values (${theme}, '2027-01-01', 1, 'company', 'A', 'b', 5, 's', 'd', 'https://a.example.com')`, /check constraint/);
  await refused("owner", `insert into measure (theme_id, title, who_is_measured, question, unit, source_name) values (${theme}, 'No weak point', 'w', 'q', '%', 's')`, /a_shown_measure_is_complete/);
  for (const table of ["theme_story", "theme_fact", "theme_example"]) await assert.rejects(all(`delete from tracker.${table}`), /restrict|never|cannot|history/i, table);
});

test("a theme's short page keeps its earlier words, and a wrong fact or reading is retired, not rewritten", async () => {
  const from = { source_name: "Example", source_date: "1 January 2027", source_url: "https://example.com/a" }, side = "towards" as const;
  const page = { id: "TH-0001", short_name: (await all("select short_name from tracker.theme where id = 'TH-0001'"))[0]!.short_name, why: "New why.", impact: "New impact.", today: "30%", today_source: from, prediction: "It will reach 40%.", decided_by: "A survey.", evidence: [{ ...from, side, text: "A dated fact." }] };
  const signals = (await all("select from tracker.signal")).length;
  await as("owner", async () => {
    const { rows: [fact] } = await db.query<{ finding: string }>("select finding from pilot.theme_facts where theme_id = 'TH-0001' limit 1");
    await addCases(db, "2027-01-02", { themes: [page] }, [{ why: "It was wrong.", fact: fact!.finding, finding: "The corrected fact." }]);
    const now = (await db.query<{ finding: string }>("select finding from pilot.theme_facts where theme_id = 'TH-0001'")).rows.map((r) => r.finding);
    assert.ok(now.includes("The corrected fact.") && !now.includes(fact!.finding));
    assert.equal((await db.query("select from tracker.theme_fact where finding = $1", [fact!.finding])).rows.length, 1, "the old words are kept");
    await addCases(db, "2027-01-02", { themes: [] }, [{ why: "It does not bear on the prediction.", fact: "The corrected fact." }]);
    assert.equal((await db.query("select from pilot.theme_facts where theme_id = 'TH-0001'")).rows.length, now.length - 1, "a fact can be taken out with nothing in its place");
    assert.deepEqual((await db.query<{ why: string }>("select why from pilot.theme_cases where theme_id = 'TH-0001'")).rows, [{ why: "New why." }]);
    assert.equal((await db.query("select from tracker.signal")).rows.length, signals, "reading facts never count as signals");
  });
  await assert.rejects(as("owner", () => addCases(db, "2027-01-02", { themes: [{ ...page, evidence: [{ ...page.evidence[0]!, source_url: "not a link" }] }] })), /check constraint/);
  await assert.rejects(as("owner", () => addCases(db, "2027-01-02", { themes: [{ ...page, short_name: "Another" }] })), /is not called/);
  await assert.rejects(all("delete from tracker.theme_case"), /history/i);
});

test("a check question is asked by the owner, answered once, and never reworded", async () => {
  const which = "(select min(id) from theme_check)";
  await refused("pipeline", "insert into theme_check (theme_id, question, forecast, asked_on, due_on) values ('TH-0001', 'q', 0.5, '2027-01-01', '2027-03-31')", DENIED);
  await refused("pipeline", `update theme_check set forecast = 0.9 where id = ${which}`, DENIED);
  await assert.rejects(all("update tracker.theme_check set question = 'easier'"), /never changes/);
  const answer = `update theme_check set answer = 'yes', answered_on = '2027-03-31', what_happened = 'It did' where id = ${which}`;
  await as("pipeline", async () => {
    await db.exec(answer);
    await assert.rejects(all(answer), /never changes/);
    await db.exec("rollback; begin");
  });
  await refused("pipeline", `update theme_check set answer = 'yes' where id = ${which}`, /check constraint/);
});

test("a finished month keeps its theme pages, and a signal's move is worked out from the chance before it", async () => {
  await as("owner", async () => {
    await db.exec("select freeze_issue('2026-12-01')");
    const kinds = (await all("select distinct record_type from issue_record where issue_id = '2026-12-01'")).map((r) => r.record_type);
    for (const kind of ["theme_story", "theme_fact", "theme_example", "theme_check", "measure", "theme_case"]) assert.ok(kinds.includes(kind), kind);
  });
  const moves = await all("select m.points, s.direction from pilot.signal_moves m join pilot.signals s on s.id = m.id");
  assert.ok(moves.length > 0);
  for (const m of moves) assert.ok(m.direction === "supports" ? m.points >= 0 : m.points <= 0);
});
