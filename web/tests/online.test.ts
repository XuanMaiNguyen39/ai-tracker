import assert from "node:assert/strict";
import { test } from "node:test";
import { connect } from "../db/connect.ts";
import { addresses, prepare } from "../db/online.ts";
import { loadSample } from "../db/sample.ts";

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
