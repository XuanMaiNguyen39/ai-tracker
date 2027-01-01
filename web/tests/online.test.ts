import assert from "node:assert/strict";
import { test } from "node:test";
import { connect } from "../db/connect.ts";
import { addresses, prepare, update } from "../db/online.ts";
import { loadSample } from "../db/sample.ts";
import { loadTrial, type Trial } from "../db/trial.ts";

const PASSWORD = "p".repeat(43);
/** A made-up address, put together here so the secrets scan does not take it for a real one. */
const made = (login: string, rest: string) => `postgresql://${login}@${rest}`;

test("Neon's address is split into a direct one for setup and a shared one for the website", () => {
  for (const given of [made("boss:secret", "ep-one-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require"), `psql '${made("boss:secret", "ep-one.us-east-1.aws.neon.tech/neondb?sslmode=require")}'`]) {
    const { setup, website } = addresses(given, PASSWORD);
    assert.equal(setup, made("boss:secret", "ep-one.us-east-1.aws.neon.tech/neondb?sslmode=verify-full"));
    assert.equal(website, made(`website:${PASSWORD}`, "ep-one-pooler.us-east-1.aws.neon.tech/neondb?sslmode=verify-full"));
  }
});

test("a wrong or hidden address is refused without repeating it", () => {
  for (const given of ["", "hello", made("boss:secret", "example.com/db"), made("boss:secret", "neon.tech.example.com/db"), made("boss:****", "ep-one.aws.neon.tech/db"), "postgresql://ep-one.aws.neon.tech/db"]) {
    assert.throws(() => addresses(given, PASSWORD), (error: Error) => /not a full Neon address/.test(error.message) && !error.message.includes("secret"));
  }
});

test("setup works from an ordinary login like Neon's, can be repeated, and leaves the website a login that only reads", async () => {
  const { db, close } = await connect();
  // Neon's login may create roles but is not a superuser, so the database's own rules apply to it.
  await db.exec("create role boss login createrole; grant create on schema public to boss; do $$ begin execute format('grant create on database %I to boss', current_database()); end $$; set session authorization boss");
  await assert.rejects(prepare(db, PASSWORD, () => Promise.reject(new Error("Stopped halfway"))), /Stopped halfway/);
  const acting = async () => (await db.query<{ yes: boolean }>("select pg_has_role('boss', 'owner', 'usage') as yes")).rows[0]!.yes;
  assert.equal(await acting(), false, "the owner's rights are given back after a failure");
  await prepare(db, PASSWORD, loadSample);
  assert.equal(await acting(), false, "the owner's rights are given back");
  await prepare(db, PASSWORD, () => assert.fail("The records were loaded twice"));
  await db.exec("reset session authorization; set session authorization website");
  await assert.rejects(db.query("select from pilot.items"), /permission denied/);
  await db.exec("set role reader");
  assert.ok((await db.query("select from pilot.items")).rows.length > 0);
  for (const sql of ["select from tracker.item", "select from tracker.reading_note", "update pilot.items set title = 'x'", "set role owner", "set role pipeline", "set role migrator"]) {
    await assert.rejects(db.query(sql), /permission denied|cannot update/, sql);
  }
  await close();
});

test("an online database gains the radar, hides what is no longer cleared, and loses nothing", async () => {
  const { db, close } = await connect();
  await db.exec("create role boss login createrole; grant create on schema public to boss; do $$ begin execute format('grant create on database %I to boss', current_database()); end $$; set session authorization boss");
  const item = (key: string) => ({
    key, name: `Example ${key}`, title: `Example development ${key}`, on: "2026-12-02", org: "Contoso", topic: "customer_crm", news: "Something new.", do: "Try it.", for: "consultant", links: [["example-firm", "https://example.com/a"]],
    evidence: [{ key: "gain", source: "example-firm", url: "https://example.com/a", published: "2026-12-02", figure: "12", unit: "percent", finding: "faster", kind: "study", direction: "supports" }], texts: { finding: `{{${key}.gain}} faster` },
  });
  const trial: Trial = {
    month: "2026-12-01", checked: "2026-12-30", items: [item("kept"), item("gone"), item("changed"), item("second")], reports: [], topics: [], ideas: [], skills: [], learning: [], notRead: [],
    sources: [{ id: "example-firm", name: "Example Firm", publisher: "Example Firm", publisher_view: "researcher", url: "https://example.com", lane: "ask_first", route: "single_page" }],
    advice: [{ reader: "consultant", on: ["gone", "kept"], body: "Rests on a hidden record." }, { reader: "engineer", on: ["kept", "second"], body: "Rests on a kept record." }],
  };
  await prepare(db, PASSWORD, (d) => loadTrial(d, trial));
  const theme = {
    area: "business" as const, place: 1, name: "An example theme", short: "Example", meaning: "What it means.", joined: "An example.", question: "Is it real?",
    claim: { wording: "By the end of 2027, more than half will use it.", plain: "Most will use it.", reading: "One survey", threshold: "50%", by: "Example Firm", ends: "2027-12-31", outlook: 0.6, reasons: "A guess." },
  };
  const later = { ...trial.sources[0]!, id: "example-later", name: "Example Later", publisher: "Example Later" };
  const fresh = { ...item("fresh"), links: [["example-later", "https://example.com/b"]], evidence: item("fresh").evidence.map((e) => ({ ...e, source: "example-later" })) };
  const set = { trial: { ...trial, sources: [...trial.sources, later], items: [item("kept"), item("second"), fresh, { ...item("changed"), news: "Said differently." }] }, radar: { month: "2026-12-01", themes: [theme], milestones: [], takeaways: [] } };
  const { rejected } = await update(db, set, ["changed"], "No longer cleared");
  assert.equal(rejected, 2);
  const { rows } = await db.query<{ title: string; status: string; owner_note: string | null }>("select title, status::text, owner_note from tracker.item order by id");
  assert.deepEqual(rows.map((r) => [r.title.split(" ").at(-1), r.status]), [["kept", "listed"], ["gone", "rejected"], ["changed", "rejected"], ["second", "listed"], ["fresh", "listed"], ["changed", "listed"]]);
  assert.equal(rows[1]!.owner_note, "No longer cleared");
  assert.deepEqual((await db.query<{ body: string }>("select body from pilot.advice")).rows.map((r) => r.body), ["Rests on a kept record."]);
  assert.equal((await db.query("select from pilot.themes")).rows.length, 1);
  await assert.rejects(update(db, set, [], "Again"), /already in this database/);
  assert.equal((await db.query("select from pilot.themes")).rows.length, 1);
  assert.equal((await db.query<{ yes: boolean }>("select pg_has_role('boss', 'owner', 'usage') as yes")).rows[0]!.yes, false, "the owner's rights are given back");
  await close();
});
