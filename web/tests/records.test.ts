import assert from "node:assert/strict";
import { test } from "node:test";
import { asJsonSchema, evidenceRecord, leadRecord, listingRecord, reportFindingRecord, scoreRecord } from "../src/lib/records.ts";
import { QUESTIONS } from "../src/lib/scoring.ts";

const evidence = {
  finding: "Support agents with an AI assistant resolved more issues per hour", figure: "14", unit: "percent", sample: null, period: null,
  supporting_passage: "a made-up passage", published: "2026-11-03", kind: "study", direction: "supports", suggested_item: "ITEM-0007",
};
const listing = {
  short_name: "Example release", title: "Example Co releases a tool", event_date: "2026-11-03", organisation: "Example Co", topic: "models_agents",
  whats_new: "A new tool.", action: "Try it on one task.", action_reader: "engineer", start_up: false, capability_marker: "incremental",
};
const report = {
  figure: "62", unit: "percent", finding: "A share rose", meaning: "Use is spreading", firm: "Example Platform", published: "2026-11-03", sample: "not stated",
  supporting_passage: "a made-up passage", about_itself: true, data_covered: "Its own customers", publisher_interest: "It sells the platform it measured",
};
const level = { level: 2, reason: "E-0001 shows it", evidence: ["E-0001"], not_enough_evidence: false };
const scored = Object.fromEntries(QUESTIONS.map((q) => [q, level]));
const lead = { title: "A report", publisher: "Example", url: "https://example.com/report", published: null, topic: null, reason: "Its own data" };

const ok = (schema: any, value: unknown) => schema.safeParse(value).success;

test("good records pass", () => {
  assert.ok(ok(evidenceRecord, evidence));
  assert.ok(ok(listingRecord, listing));
  assert.ok(ok(reportFindingRecord, report));
  assert.ok(ok(scoreRecord, scored));
  assert.ok(ok(leadRecord, lead));
});

test("an agent cannot set what the pipeline sets, or add a figure to a search result", () => {
  assert.ok(!ok(evidenceRecord, { ...evidence, source_id: "mine" }));
  assert.ok(!ok(evidenceRecord, { ...evidence, checked: "2026-11-04" }));
  assert.ok(!ok(scoreRecord, { ...scored, points: 99 }));
  assert.ok(!ok(leadRecord, { ...lead, figure: "62" }));
});

test("bad records are refused", () => {
  for (const change of [{ supporting_passage: "x".repeat(301) }, { published: "2026-02-30" }, { published: "last week" }, { finding: "  " }, { kind: "rumour" }, { figure: undefined }]) {
    assert.ok(!ok(evidenceRecord, { ...evidence, ...change }), JSON.stringify(change));
  }
  assert.ok(!ok(listingRecord, { ...listing, short_name: "x".repeat(31) }));
  assert.ok(!ok(listingRecord, { ...listing, whats_new: "word ".repeat(61) }));
  assert.ok(ok(listingRecord, { ...listing, whats_new: "word ".repeat(60) }));
  assert.ok(!ok(reportFindingRecord, { ...report, data_covered: null }));
  assert.ok(ok(reportFindingRecord, { ...report, about_itself: false, data_covered: null, publisher_interest: null }));
  for (const change of [{ level: 5 }, { level: 1.5 }, { reason: "" }, { evidence: [] }, { not_enough_evidence: true }]) {
    assert.ok(!ok(scoreRecord, { ...scored, proof: { ...level, ...change } }), JSON.stringify(change));
  }
  assert.ok(!ok(scoreRecord, { ...scored, proof: undefined }));
  assert.ok(!ok(leadRecord, { ...lead, url: "javascript:alert(1)" }));
});

test("each format can be described to the agent platform", () => {
  for (const record of [evidenceRecord, listingRecord, reportFindingRecord, scoreRecord, leadRecord]) {
    assert.equal((asJsonSchema(record) as any).additionalProperties, false);
  }
});
