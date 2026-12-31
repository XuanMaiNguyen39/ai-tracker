// How a signal is judged: the sum, the four levels, and the rules the database keeps.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { connect } from "../db/connect.ts";
import { migrate, type Db } from "../db/migrate.ts";
import { addRating, addRatingVersions, RATING_RULES as rules, type NewRating } from "../db/rating.ts";
import { loadSample } from "../db/sample.ts";
import { levelName, rate, settleRating, shown, type Judged } from "../src/lib/rating.ts";

const judge = (reach: number, impact: number, effort: number, proof: number, need: string | null, more: Partial<Judged> = {}) => rate({ reach, impact, effort, proof, need, ...more }, rules);

test("the approved examples give the approved scores", () => {
  // Reach, impact, effort, Proof, need: RICE, need score, level. From the research behind the rule.
  const examples: [number, number, number, number, string, string, string, string][] = [
    [3, 2, 1, 4, "customers", "6", "8.9", "act_now"],
    [10, 1, 0.5, 2, "return", "10", "9.7", "look_closer"],
    [10, 0.5, 0.5, 2, "software", "5", "7.8", "watch"],
    [3, 1, 1, 1, "advisory", "0.75", "6.5", "low_priority"],
    [3, 0.25, 1, 1, "customers", "0.19", "8.9", "low_priority"],
  ];
  for (const [r, i, e, p, need, rice, score, level] of examples) {
    const got = judge(r, i, e, p, need);
    assert.deepEqual([shown(got.rice, 2), shown(got.needScore!), got.level], [rice, score, level]);
  }
  assert.deepEqual(rules.needs.map((n) => shown(n.evidence + n.priority)), ["9.7", "8.9", "8", "7.8", "7.8", "8.3", "8.4", "6.5", "6"]);
});

test("a law always counts as the least effort", () => {
  assert.deepEqual([judge(10, 3, 2, 4, "govern", { law: true }).rice, judge(10, 3, 2, 4, "govern").rice], [60, 15]);
});

test("weak proof keeps a big signal at Look closer, and says why", () => {
  const weak = judge(10, 1, 0.5, 2, "return");
  assert.deepEqual([weak.level, weak.needsProof], ["look_closer", true]);
  const small = judge(10, 1, 1, 4, "models"); // the need itself is below the top line, so more proof would not help
  assert.deepEqual([small.level, small.needsProof], ["look_closer", false]);
});

test("an attack nobody confirms this month stops at Watch, and never rises to it", () => {
  assert.equal(judge(10, 1, 0.5, 4, "secure", { attack: "not_confirmed" }).level, "watch");
  assert.equal(judge(1, 1, 1, 4, "secure", { attack: "not_confirmed" }).level, "low_priority");
  assert.equal(judge(3, 3, 0.5, 4, "secure", { attack: "confirmed" }).level, "act_now");
});

test("a signal that fits no need has a RICE score but no level", () => {
  assert.deepEqual([judge(3, 1, 1, 3, null).level, judge(3, 1, 1, 3, null).rice], [null, 2.4]);
});

test("levels outside the list are refused", () => {
  assert.throws(() => judge(5, 1, 1, 3, "return"), /not a level of reach/);
  assert.throws(() => judge(3, 1, 1, 5, "return"), /not a Proof level/);
  assert.throws(() => judge(3, 1, 1, 3, "fame"), /No need/);
});

test("the top level waits for a second rating that agrees and for a person on a maker's own launch", () => {
  const top = judge(3, 2, 1, 4, "customers"), lower = judge(3, 1, 1, 4, "customers");
  assert.equal(settleRating(top, undefined).level, "look_closer");
  assert.match(settleRating(top, lower).held!, /second rating/);
  assert.match(settleRating(top, top, true).held!, /own launch/);
  assert.deepEqual(settleRating(top, top), { level: "act_now", held: null });
  assert.deepEqual(settleRating(lower, top), { level: "watch", held: null });
});

test("bad news is never called Gold", () => {
  assert.deepEqual([levelName("act_now", "opportunity", 2, rules), levelName("act_now", "risk", 3, rules), levelName("act_now", "risk", 2, rules), levelName("act_now", "rule", 3, rules)], ["Gold", "Critical risk", "Act now", "Act now"]);
  assert.equal(levelName("watch", "risk", 3, rules), "Watch");
});

// The database ------------------------------------------------------------------------------------------------------
let db: Db;
before(async () => { ({ db } = await connect(undefined)); await migrate(db); await loadSample(db); });
async function as<T>(role: string, steps: () => Promise<T>): Promise<T> {
  await db.exec(`begin; set local search_path = tracker; set local role ${role}`);
  try { return await steps(); } finally { await db.exec("rollback"); }
}
const rows = async (sql: string, values: unknown[] = []) => (await db.query(sql, values)).rows as any[];
const idOf = async (name: string) => (await rows("select id from tracker.item where short_name = $1", [name]))[0].id as string;
const again = async (name: string, more: Partial<NewRating>) => {
  const item = await idOf(name);
  const [{ run_id: run }] = await rows("select run_id from tracker.item where id = $1", [item]);
  const evidence = (await rows("select id from tracker.evidence where item_id = $1 limit 1", [item])).map((e) => e.id);
  return addRating(db, { item, run, kind: "opportunity", type: "Enterprise use", themes: [], levels: [3, 1, 1, 3], need: "customers", evidence, ...more });
};

test("readers see each signal's newest rating with its need, theme and month", async () => {
  const got = await rows("select short_name as name, kind, rating ->> 'final_level' as level, rating ->> 'need_name' as need, rating ->> 'month' as month, jsonb_array_length(themes) as themes from pilot.items where short_name in ('Claims automation', 'Helpdesk assistants', 'Reasoning model') order by 1");
  assert.deepEqual(got, [
    { name: "Claims automation", kind: "opportunity", level: "watch", need: "Get a real return from AI", month: "2026-12-01", themes: 1 },
    { name: "Helpdesk assistants", kind: "opportunity", level: "act_now", need: "Serve customers better with AI", month: "2026-10-01", themes: 1 },
    { name: "Reasoning model", kind: null, level: null, need: null, month: null, themes: null },
  ]);
});

test("a finished month keeps the rating it had", async () => {
  const [old] = await rows("select copy -> 'rating' ->> 'rice' as rice from pilot.issue_records where issue_id = '2026-10-01' and record_type = 'item' and copy ->> 'short_name' = 'Claims automation'");
  assert.equal(Number(old.rice), 1.6);
});

test("the highest impact needs a rule, or an attack with its official record", async () => {
  await as("pipeline", () => assert.rejects(again("Helpdesk assistants", { levels: [3, 3, 1, 4] }), /highest impact/));
  await as("pipeline", async () => {
    const item = await idOf("Service agent reversal");
    const [e] = await rows("select id from evidence where item_id = $1 limit 1", [item]);
    const risk = { kind: "risk", type: "Security", need: "secure", levels: [3, 3, 0.5, 4], blind: [3, 3, 0.5, 4] } as const;
    const [other] = await rows("select id from evidence where item_id <> $1 limit 1", [item]);
    await assert.doesNotReject(again("Service agent reversal", { ...risk, levels: [...risk.levels], blind: [...risk.blind], attack: { confirmedOn: "2026-12-10", evidence: e.id, by: "code" } }));
    await assert.rejects(again("Service agent reversal", { ...risk, levels: [...risk.levels], blind: [...risk.blind], attack: { confirmedOn: "2026-12-10", evidence: other.id, by: "code" } }), /checked evidence about it/);
  });
});

test("ratings and needs are history, and only the owner can lower a level", async () => {
  await as("owner", () => assert.rejects(rows("update item_rating set rice = 60"), /permission denied/));
  await as("migrator", () => assert.rejects(rows("update item_rating set rice = 60"), /keeps its history/));
  await as("pipeline", () => assert.rejects(rows("insert into customer_need values ('v1', 'x', 'x', 1, 1)"), /permission denied/));
  const copy = (level: string) => `insert into item_rating (item_id, run_id, rating_version, rated_by, reach, impact, effort, proof, need, reach_reason, impact_reason, effort_reason, confidence, rice, need_evidence, need_priority, need_score, level, level_override, override_reason)
    select item_id, run_id, rating_version, 'owner', reach, impact, effort, proof, need, reach_reason, impact_reason, effort_reason, confidence, rice, need_evidence, need_priority, need_score, level, '${level}', 'Example reason' from item_rating where level = 'watch' limit 1`;
  await as("owner", () => rows(copy("low_priority")));
  await as("owner", () => assert.rejects(rows(copy("act_now")), /override_only_lowers/));
});

test("a second load leaves the stored version alone", async () => {
  await as("owner", () => addRatingVersions(db));
  assert.deepEqual(await rows("select count(*)::int as n from tracker.customer_need"), [{ n: 9 }]);
});
