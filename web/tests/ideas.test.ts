/** The order of our best guesses, and the visitor's own idea. */
import assert from "node:assert/strict";
import { test } from "node:test";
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
