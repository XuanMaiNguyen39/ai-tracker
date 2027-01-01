/** One month's new signals reach every page together, move no chance, and need words the checker has passed. Everything here is made up. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { withRole } from "../collector/collect.ts";
import { connect } from "../db/connect.ts";
import { add } from "../db/fill.ts";
import { migrate, type Db } from "../db/migrate.ts";
import { addMonth, sentences, type NewMonth, type Passed } from "../db/month.ts";
import { loadSample } from "../db/sample.ts";
import { checkMonth } from "../pipeline/month.ts";
import { pretend } from "./pretend.ts";

/** As online, where the month's step may do only what the pipeline may. */
const asPipeline = (db: Db, month: NewMonth, passed: Passed, today: string) => withRole(db, "pipeline", () => addMonth(db, month, passed, today));

const TODAY = "2027-01-02";

async function start() {
  const { db, close } = await connect();
  await migrate(db);
  await loadSample(db);
  const one = async (sql: string, values?: unknown[]) => (await db.query<any>(sql, values)).rows[0];
  const claim = await one("select c.id, c.starts_on::text as month, t.short_name as theme from tracker.claim c join tracker.theme t on t.id = c.theme_id order by c.id limit 1");
  const open = (await one("select month::text as month from tracker.issue where frozen_at is null order by 1 desc limit 1")).month;
  const from = await one("select e.source_id, e.run_id, e.document_id, e.url from tracker.evidence e where document_id is not null limit 1");
  // A development the checker questioned, found in the month the first chances describe.
  const item = await add(db, "item", { run_id: from.run_id, short_name: "Example lift", title: "Example lift rises", event_date: claim.month, organisation: "Example Org", topic: "models_agents", whats_new: "Too broad.", action: "Read it.", action_reader: "student", start_up: false, first_seen: TODAY, owner_note: "The checker questioned: whats_new" });
  await db.query("insert into tracker.item_source (item_id, source_id, url, document_id) values ($1, $2, $3, $4)", [item, from.source_id, from.url, from.document_id]);
  const evidence = await add(db, "evidence", { ...from, item_id: item, finding: "The made-up lift rose 5%.", supporting_passage: "The lift rose 5%.", published: claim.month, checked: TODAY, kind: "vendor_claim", direction: "supports", check_result: "passed" });
  const month: NewMonth = {
    month: open,
    signals: [{ item, name: "Example lift", kind: "opportunity", type: "New capability", levels: [10, 1, 0.5, 2], need: "models", themes: [claim.theme], listing: { whats_new: "The made-up lift rose 5%." }, fact: "The lift rose 5%.", what: "A made-up lift rose. It was small.", actions: ["a", "b", "c"], function: "Whole business", industry: "Any", region: "global",
      evidence: [{ id: evidence, proof: 2, theme: claim.theme, direction: "supports", direct: true, origin: "Example origin 1" }] }],
    takeaways: [{ theme: claim.theme, reader: "student", sentence: "New words.", action: "Do it.", figure: "5%", meaning: "of a made-up lift.", source: "Example" }],
    milestones: [{ theme: claim.theme, month: claim.month, name: "Example lift", state: "happened", what: "A made-up lift rose." }],
    moves: [], skills: [], links: [],
  };
  return { db, close, one, month, item, evidence, passed: { [item]: sentences(month.signals[0]!) } };
}

test("a questioned development is listed with its checked words, and shows with its theme without moving a chance", async () => {
  const { db, close, one, month, item, evidence, passed } = await start();
  try {
    const chances = async () => (await db.query("select claim_id, after, independent from tracker.outlook order by claim_id, issue_id")).rows;
    const before = await chances();
    assert.deepEqual(await asPipeline(db, month, passed, TODAY), { signals: 1, listed: 1 });
    assert.deepEqual(await chances(), before);
    const shown = await one("select * from pilot.items where id = $1", [item]);
    assert.deepEqual([shown.status, shown.whats_new, shown.texts.finding, shown.rating.final_level], ["listed", "The made-up lift rose 5%.", "The lift rose 5%.", "look_closer"]);
    assert.deepEqual(await one("select s.issue_id, s.evidence_revision, e.proof, o.what from tracker.signal s join tracker.evidence e on (e.id, e.revision) = (s.evidence_id, s.evidence_revision) join tracker.origin_group o on o.id = s.origin_id where e.id = $1", [evidence]), { issue_id: null, evidence_revision: 2, proof: 2, what: "Example origin 1" });
    assert.equal((await one("select count(*)::int as n from tracker.origin_group where what = 'Example origin 1' and id in (select origin_id from tracker.signal)")).n, 1);
    assert.equal((await one("select sentence from tracker.takeaway where reader = 'student' and issue_id = $1", [month.month])).sentence, "New words.");
  } finally {
    await close();
  }
});

test("words the checker has not passed stop everything, and nothing is left behind", async () => {
  const { db, close, one, month, item, passed } = await start();
  try {
    await assert.rejects(asPipeline(db, month, { [item]: passed[item]!.slice(1) }, TODAY), /has not passed/);
    await assert.rejects(asPipeline(db, { ...month, signals: [{ ...month.signals[0]!, name: "Another" }] }, passed, TODAY), /is not Another/);
    assert.equal((await one("select status from tracker.item where id = $1", [item])).status, "candidate");
    assert.equal((await one("select count(*)::int as n from tracker.signal s join tracker.evidence e on e.id = s.evidence_id where e.item_id = $1", [item])).n, 0);
  } finally {
    await close();
  }
});

test("the checker sees each new sentence once, and its cost is in the month's record", async () => {
  const { db, close, one, month, item, evidence } = await start();
  try {
    await db.query("insert into tracker.run (kind, covers_month, started_on, cap_cents, state, step) values ('automatic', $1, $2, 2500, 'waiting', 'example') on conflict do nothing", [month.month, TODAY]);
    let round = 0;
    const checker = pretend(() => (round++ ? { claims: [{ sentence: 1, verdict: "supported", evidence: [evidence], reason: "Example." }] }
      : { claims: [1, 2, 3, 4].map((sentence) => ({ sentence, verdict: sentence === 3 ? "not_supported" : "supported", evidence: sentence === 3 ? [] : [evidence], reason: "Example." })) }));
    const first = await checkMonth(db, month, {}, checker, 200);
    assert.deepEqual(first.passed, { [item]: ["The made-up lift rose 5%.", "The lift rose 5%.", "It was small."] });
    assert.match(first.refused[0]!, /A made-up lift rose/);
    assert.equal(Number((await one("select sum(cost_cents) as n from tracker.agent_session where agent = 'verifier' and started_at > now() - interval '1 minute'")).n), first.cents);
    assert.deepEqual((await checkMonth(db, month, first.passed, checker, 200)).refused, []);
    assert.doesNotMatch(checker.started.at(-1)!.job.message, /It was small/);
  } finally {
    await close();
  }
});
