/** The order of our best guesses, and the visitor's own idea. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { connect } from "../db/connect.ts";
import type { NewIdeas, WayForward } from "../db/ideas.ts";
import { migrate } from "../db/migrate.ts";
import { loadSample } from "../db/sample.ts";
import { moreIdeas } from "../pipeline/month.ts";
import { affectedLine, CHOICES, filled, rankIdeas, summary, timingOf, withPlace, worstLine } from "../src/lib/ideas.ts";

const idea = (name: string, points: number | null, count = 1, more = {}) => ({ name, outcome: "kept" as const, effort: "under_a_week" as const, timing: "this_year" as const, example_points: points, example_count: count, ...more });

test("Proof sets the order, examples settle a tie, and effort and timing only rule ideas out", () => {
  const ranked = rankIdeas([
    idea("fourth", 40), idea("tie, one example", 56), idea("tie, three examples", 56, 3), idea("strongest", 65, 1, { effort: "several_weeks" }),
    idea("too slow", 90, 1, { effort: "several_weeks", timing: "soon" }), idea("only the problem", 0), idea("no example", null), idea("left out", 99, 1, { outcome: "dropped" }),
  ]);
  assert.deepEqual(ranked.map((i) => i.name), ["strongest", "tie, three examples", "tie, one example"]);
  assert.deepEqual(rankIdeas([idea("only the problem", 0)]), []);
});

test("The next known date sets the timing", () => {
  assert.deepEqual([null, "2027-03-31", "2027-04-01", "2027-12-31", "2028-01-01"].map((d) => timingOf(d, "2026-12-01")), ["no_rush", "soon", "this_year", "this_year", "no_rush"]);
});

test("Choices use the visitor's own place, and the summary leaves out what was not answered", () => {
  assert.equal(filled("A plain guide for [industry] in [place]", {}), "A plain guide for your industry in your place");
  assert.equal(filled("A plain guide for [industry] in [place]", { industry: "Health", place: "Fiji" }), "A plain guide for health in Fiji");
  assert.equal(affectedLine("New staff", "Do it faster"), "Help new staff do it faster");
  assert.equal(worstLine("A rule is broken", "A second check by a person"), "A second check by a person, in case a rule is broken");
  assert.equal(summary({}), "");
  assert.equal(summary({ affected: "Help students", drops: { affected: "it would be guesswork" }, pick: "affected" }), "Who is affected: Help students (dropped: it would be guesswork)");
});

test("A new place goes into a line that came from a choice, never into one the visitor typed", () => {
  const choice = CHOICES.closer.find((c) => c.includes("[place]"))!;
  const own = { place: "New Zealand", closer: filled(choice, { place: "New Zealand" }) };
  assert.equal(withPlace(own, { place: "Australia" }).closer, filled(choice, { place: "Australia" }));
  assert.equal(withPlace({ ...own, closer: "Only for New Zealand farms" }, { place: "Australia" }).closer, "Only for New Zealand farms");
});

test("Who did it, what changed and the link are kept only when someone has done it", () => {
  const own = { whoDid: "Acme", changed: "Calls fell", link: "https://example.com/a" };
  assert.match(summary({ ...own, proof: CHOICES.proof[0] }), /Acme\. Calls fell\. https:\/\/example\.com\/a/);
  assert.doesNotMatch(summary({ ...own, proof: CHOICES.proof[3] }), /Acme/);
});

test("New signals join a month's ideas: one steps aside, a stored idea gains proof, and everything is ranked again", async () => {
  const { db, close } = await connect(undefined);
  try {
    await migrate(db);
    await loadSample(db);
    const way: WayForward = {
      kind: "product", field: "our_domain", problem: "A problem.", who_pays: "A buyer.", why_now: "Costs fell.", first_test: "Ask three buyers.", proves_it_wrong: "None would pay.", ai_does: ["Drafts"], people_do: ["Check"],
      resources: [{ name: "A tool", what: "Free software.", link: "https://example.com" }], similar_example: { who: "A firm", found: "It worked.", limits: "It was small.", link: "https://example.com" },
      warning_case: { who: "Another firm", found: "It stopped.", instead: "Keep a person there.", link: "https://example.com" }, role_uses: { consultant: "Offer a trial.", engineer: "Build it.", student: "Explain it." },
    };
    const more = (item: string): NewIdeas => ({
      sample: false, best: { "Handover map": way },
      signals: [{ item, question: "What if it never learns?", ideas: [
        { angle: "affected", saw: "A finding.", name: "New loop", says: "An idea.", does: "automate", form: "prototype", alone: false, aloneWhy: "It needs a team.", example: { note: "A pilot.", exact: true, points: 34, count: 1 } },
        { angle: "best_worst", saw: "A finding.", name: "New handover", says: "An idea.", merged: { into: "Handover map", note: "Already there." } },
        ...(["closer", "lasts"] as const).map((angle) => ({ angle, saw: "A finding.", name: `New ${angle}`, says: "An idea.", dropped: { reason: "guesswork" as const, note: "It would be guesswork." } })),
      ] }],
      aside: [{ item: "", why: "Its idea has been passed." }],
      found: { "Handover map": { note: "A real test.", exact: true, points: 60, count: 1, freeCheckedOn: "2027-01-02" } },
      standing: { "Newcomers first": "Stays first.", "Handover map": "New here." },
    });
    const { rows: [spare] } = await db.query<{ id: string }>("select id from tracker.item where id not in (select item_id from tracker.idea_signal) and merged_into is null order by id limit 1");
    const signalOf = async (name: string) => (await db.query<{ item_id: string }>("select item_id from tracker.idea_path where name = $1", [name])).rows[0]!.item_id;
    const given = more(spare!.id), month = "2026-12-01";
    await assert.rejects(moreIdeas(db, month, { ...given, aside: [{ item: await signalOf("Newcomers first"), why: "No longer needed." }] }, "2027-01-02"), /stays on the page/);
    await assert.rejects(moreIdeas(db, month, { ...given, best: {}, aside: [] }, "2027-01-02"), /needs its way forward/);
    const before = (await db.query("select from tracker.idea_path")).rows.length;
    await moreIdeas(db, month, { ...given, aside: [{ item: await signalOf("Small-firm workshop"), why: "Its idea has been passed." }] }, "2027-01-02");
    assert.equal((await db.query("select from tracker.idea_path")).rows.length, before + 4, "nothing is deleted");
    const top = (await db.query<{ name: string; standing: string | null }>("select name, standing from pilot.idea_paths where rank is not null order by rank")).rows;
    assert.deepEqual(top.map((t) => [t.name, t.standing]), [["Newcomers first", "Stays first."], ["Handover map", "New here."], ["Decision register", null]]);
    assert.deepEqual((await db.query<{ title: string }>("select title from pilot.best_ideas order by rank")).rows.map((r) => r.title), ["Newcomers first", "Handover map", "Decision register"]);
    assert.deepEqual((await db.query<{ place: number | null }>("select place from pilot.idea_signals order by place")).rows.map((r) => r.place), [1, 2, 3, null]);
  } finally { await close(); }
});
