// The owner's desk in the database: what its role can do, and that it can do nothing else.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { connect } from "../db/connect.ts";
import { migrate, type Db } from "../db/migrate.ts";
import { loadSample } from "../db/sample.ts";
import { withRole } from "../collector/collect.ts";

let db: Db, close: () => Promise<void>;
const all = async (sql: string, values?: unknown[]) => (await db.query<any>(sql, values)).rows;
/** As the website: its own login, then the desk's role for one transaction. */
const desk = async (sql: string, values?: unknown[]) => {
  await db.exec("reset session authorization; set session authorization website; begin; set local role desk");
  try { const rows = await all(sql, values); await db.exec("commit"); return rows; }
  catch (error) { await db.exec("rollback"); throw error; }
  finally { await db.exec("reset session authorization; set session authorization boss"); }
};
const review = (...values: unknown[]) => desk("select desk.review($1, $2, $3, $4, $5)", [...values, ...Array(5 - values.length).fill(null)]);
const item = async (where: string) => (await all(`select i.*, s.final_label::text as label from tracker.item i left join tracker.score s on s.id = i.current_score_id where ${where} order by i.id limit 1`))[0];

before(async () => {
  ({ db, close } = await connect());
  await db.exec("create role boss login createrole; grant create on schema public to boss; do $$ begin execute format('grant create on database %I to boss', current_database()); end $$; set session authorization boss");
  await migrate(db);
  await db.exec("grant owner to current_user"); // only for the load, as the real setup does
  await loadSample(db);
  await db.exec("revoke owner from current_user");
  await db.exec("create role website login noinherit; grant reader, desk to website");
});
after(() => close());

test("the setup login is left without the owner's rights", async () => {
  for (const role of ["owner", "desk_actions"]) assert.equal((await all("select pg_has_role('boss', $1, 'usage') as yes", [role]))[0].yes, false, role);
});

test("the desk's role opens its own views and nothing else", async () => {
  for (const view of ["items", "texts", "runs"]) await desk(`select * from desk.${view}`);
  for (const sql of ["select from tracker.item", "select from tracker.reading_note", "select from tracker.reading_quote", "update tracker.item set title = 'x'", "delete from tracker.score", "insert into tracker.setting values ('x', '1', 'x')", "set role owner", "select tracker.freeze_issue('2027-01-01')"]) {
    await assert.rejects(desk(sql), /permission denied/, sql);
  }
  await db.exec("set session authorization default; set session authorization website; begin; set local role reader");
  await assert.rejects(db.query("select desk.finish_month('2027-01-01')"), /permission denied/);
  await db.exec("rollback; reset session authorization; set session authorization boss");
});

test("accept, lower and reject each do what they say, and keep history", async () => {
  const scored = await item("i.status = 'live' and i.review_state = 'not_yet_reviewed' and s.final_label = 'Promising'");
  await assert.rejects(review("item", scored.id, "lowered", "Weak sample", "Gold"), /lower label than Promising/);
  await assert.rejects(review("item", scored.id, "lowered", " ", "Watch"), /Give a reason/);
  await review("item", scored.id, "lowered", "Weak sample", "Watch");
  const lowered = await item(`i.id = '${scored.id}'`);
  assert.deepEqual([lowered.label, lowered.review_state], ["Watch", "lowered"]);
  assert.equal((await all("select count(*)::int as n from tracker.score where item_id = $1 and scored_by <> 'blind_agent'", [scored.id]))[0].n, 2, "the first score is still there");

  const listed = await item("i.status = 'listed' and i.review_state = 'not_yet_reviewed'");
  await review("item", listed.id, "accepted");
  assert.equal((await item(`i.id = '${listed.id}'`)).review_state, "accepted");
  const other = await item("i.status = 'live' and i.review_state = 'not_yet_reviewed'");
  await review("item", other.id, "rejected", "Not new");
  assert.equal((await all("select from pilot.items where id = $1", [other.id])).length, 0);
  assert.equal((await item(`i.id = '${other.id}'`)).status, "rejected", "it is hidden, not deleted");
  await assert.rejects(review("item", "ITEM-9999", "accepted"), /no such item/);

  const [advice] = await desk("select * from desk.texts where kind = 'advice' limit 1");
  await review("advice", String(advice.id), "rejected", "Too vague");
  assert.equal((await all("select from pilot.advice where id = $1", [advice.id])).length, 0);
  await assert.rejects(review("advice", String(advice.id), "lowered", "x", "Watch"), /cannot be done/);
  await assert.rejects(review("setting", "1", "accepted"), /cannot be done/);
});

test("something the checker held back is shown once the owner accepts it", async () => {
  const listed = await item("i.status = 'listed'");
  await withRole(db, "owner", () => db.query("update tracker.item set status = 'candidate', review_state = 'not_yet_reviewed', owner_note = 'The checker questioned: title', listing_checked_at = null where id = $1", [listed.id]));
  assert.equal((await desk("select held_back from desk.items where id = $1", [listed.id]))[0].held_back, "The checker questioned: title");
  await review("item", listed.id, "accepted");
  assert.equal((await all("select from pilot.items where id = $1", [listed.id])).length, 1);
});

test("a month is finished once, and never while a run is going", async () => {
  const [open] = await all("select month::text from tracker.issue where frozen_at is null order by month desc limit 1");
  await withRole(db, "pipeline", () => db.query("insert into tracker.run (kind, covers_month, cap_cents, state) values ('one_click', $1, 400, 'waiting') on conflict (id) do update set state = 'waiting'", [open.month]));
  await assert.rejects(desk("select desk.finish_month($1)", [open.month]), /has not finished yet/);
  await withRole(db, "pipeline", () => db.query("update tracker.run set state = 'finished' where covers_month = $1", [open.month]));
  const [done] = await desk("select desk.finish_month($1) as copied", [open.month]);
  assert.ok(done.copied > 0);
  await assert.rejects(desk("select desk.finish_month($1)", [open.month]), /already finished/);
  await assert.rejects(desk("select desk.finish_month('2031-01-01')"), /no such month/);
});

test("the owner saves a signal under one category, changes it and takes it off, and only the desk's role sees the list", async () => {
  const shown = (await item("i.status in ('live', 'listed') and i.merged_into is null")).id, before = await item(`i.id = '${shown}'`);
  const save = (id: string, category: string | null) => desk("select desk.save_signal($1, $2)", [id, category]);
  const list = () => desk("select id, category from desk.saved_signals");
  await save(shown, "star");
  await save(shown, "no");
  assert.deepEqual(await list(), [{ id: shown, category: "no" }]);
  assert.deepEqual(await item(`i.id = '${shown}'`), before, "the signal itself is unchanged");
  await assert.rejects(save(shown, "gold"), /check constraint/);
  await assert.rejects(save("ITEM-none", "star"), /no such signal/);
  await assert.rejects(desk("select from tracker.saved_signal"), /permission denied/);
  await assert.rejects(desk("delete from tracker.saved_signal"), /permission denied/);
  await db.exec("set session authorization default; set session authorization website; begin; set local role reader");
  await assert.rejects(db.query("select from desk.saved_signals"), /permission denied/);
  await db.exec("rollback; reset session authorization; set session authorization default; set session authorization website; begin; set local role reader");
  await assert.rejects(db.query("select desk.save_signal($1, 'star')", [shown]), /permission denied/);
  await db.exec("rollback; reset session authorization; set session authorization boss");
  await save(shown, null);
  assert.deepEqual(await list(), []);
});
