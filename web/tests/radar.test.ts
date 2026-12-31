// The radar's records: how themes, signals and outlooks behave in the database.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { connect } from "../db/connect.ts";
import { add } from "../db/fill.ts";
import { migrate, type Db } from "../db/migrate.ts";
import { updateOutlooks } from "../db/radar.ts";
import { loadSample } from "../db/sample.ts";

let db: Db;
before(async () => {
  ({ db } = await connect(undefined));
  await migrate(db);
  await loadSample(db);
});
/** Runs steps as one role and takes everything back afterwards. */
async function as<T>(role: string, steps: () => Promise<T>): Promise<T> {
  await db.exec(`begin; set local search_path = tracker; set local role ${role}`);
  try { return await steps(); } finally { await db.exec("rollback"); }
}
const rows = async (sql: string, values: unknown[] = []) => (await db.query(sql, values)).rows as any[];
const refused = (role: string, sql: string, why: RegExp) => as(role, () => assert.rejects(rows(sql), why));
const shown = async () => Object.fromEntries((await rows("select t.short_name as name, o.issue_id::text as month, o.after from tracker.outlook o join tracker.claim c on c.id = o.claim_id join tracker.theme t on t.id = c.theme_id order by 1, 2")).map((r) => [`${r.name} ${r.month.slice(5, 7)}`, Math.round(r.after * 1000) / 10]));

test("each month starts where the last one ended, and only new evidence moves it", async () => {
  const all = await shown();
  assert.deepEqual(["10", "11", "12"].map((m) => all[`Example agents ${m}`]), [60, 73, 73]);
  assert.deepEqual(["10", "11", "12"].map((m) => all[`Example service ${m}`]), [50, 35.7, 35.7]);
  assert.deepEqual(["10", "11", "12"].map((m) => all[`Example returns ${m}`]), [55, 55, 75.3]);
});

test("a theme short of five signals says so, and working a month out again changes nothing", async () => {
  const before = await shown();
  await as("pipeline", async () => { await updateOutlooks(db, "2026-12-01"); assert.deepEqual(await shown(), before); });
  assert.deepEqual(await rows("select independent, enough from pilot.outlooks o join pilot.themes t on t.id = o.theme_id where t.short_name = 'Example rules' and o.issue_id = '2026-12-01'"), [{ independent: 2, enough: false }]);
});

test("a signal taken back later undoes its move in the open month, and finished months stay", async () => {
  await as("owner", async () => {
    await rows("update signal set removed_in = '2026-12-01', removed_reason = 'The study was withdrawn' where issue_id = '2026-11-01' and direction = 'supports'");
    await db.exec("set local role pipeline");
    await updateOutlooks(db, "2026-12-01");
    const all = await shown();
    assert.deepEqual([all["Example agents 11"], all["Example agents 12"]], [73, 60]);
  });
});

test("finished months refuse new signals and changed outlooks", async () => {
  await refused("owner", "update signal set removed_in = '2026-11-01', removed_reason = 'x' where issue_id = '2026-11-01'", /month is finished/);
  await refused("pipeline", "delete from outlook where issue_id = '2026-11-01'", /never changes/);
  await refused("pipeline", "delete from origin_effect where issue_id = '2026-11-01'", /never changes/);
});

test("nobody can type in an outlook or change a published claim", async () => {
  await refused("owner", "update outlook set after = 0.9", /permission denied/);
  await refused("owner", "update claim set wording = 'Something easier'", /never changes/);
  await refused("pipeline", "update signal set removed_reason = 'x'", /permission denied/);
  await refused("owner", "update claim set answer = 'void', answered_on = '2026-12-31'", /check constraint/);
});

test("two themes never share a place, and only the owner makes other theme changes", async () => {
  await refused("owner", "insert into theme_position (theme_id, place, from_month) select id, 1, '2026-12-01' from theme where short_name = 'Example rules'", /place is taken/);
  await refused("pipeline", "insert into theme_change (month, kind, themes, reason, decided_by) values ('2026-12-01', 'left', '{TH-0001}', 'x', 'code')", /check constraint/);
});

test("a report from an origin that was only counted by hand waits for its earlier evidence", async () => {
  await db.exec("begin; set local search_path = tracker");
  try {
    const [c] = await rows("select c.id, k.origin_id from claim c join counted_origin k on k.claim_id = c.id join theme t on t.id = c.theme_id where t.short_name = 'Example skills' limit 1");
    const [e] = await rows("select id, revision from evidence where published >= '2026-12-01' and proof is not null order by id limit 1");
    await add(db, "signal", { claim_id: c.id, evidence_id: e.id, evidence_revision: e.revision, origin_id: c.origin_id, issue_id: "2026-12-01", run_id: "2026-12:open", direction: "supports", bearing: "direct", vendor: false });
    await assert.rejects(updateOutlooks(db, "2026-12-01"), /counted by hand/);
  } finally { await db.exec("rollback"); }
});

test("closing a month keeps its radar", async () => {
  const kept = await rows("select record_type, count(*)::int as n from pilot.issue_records where issue_id = '2026-11-01' and record_type in ('theme', 'outlook', 'signal') group by 1 order by 1");
  assert.deepEqual(kept, [{ record_type: "outlook", n: 6 }, { record_type: "signal", n: 2 }, { record_type: "theme", n: 6 }]);
});
