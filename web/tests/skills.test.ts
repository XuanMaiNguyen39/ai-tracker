/** The paths on the Skills page. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkDue, linked, pathsThrough, skillPaths } from "../src/lib/skills.ts";

const human = [{ id: "a" }, { id: "b" }, { id: "c" }], technical = [{ id: 1 }, { id: 2 }];
const link = (human_skill_id: string, theme_id: string, skill_id: number | null, signal: string) => ({ human_skill_id, theme_id, skill_id, signal });
const paths = skillPaths({ human, technical, links: [link("a", "x", 2, "s1"), link("a", "x", 1, "s2"), link("a", "x", 1, "s3"), link("b", "y", null, "s4")] });

test("Signals behind the same path are listed together, and a link without a technical skill plays no path", () => {
  assert.deepEqual(paths, [
    { human: "a", theme: "x", skill: 1, signals: ["s2", "s3"] }, { human: "a", theme: "x", skill: 2, signals: ["s1"] },
    { human: "c", theme: null, skill: null, signals: [] }, // nothing stresses it at all
  ]);
});

test("Choosing something shows its paths, or lights it alone", () => {
  assert.equal(pathsThrough(paths, null).length, 3);
  assert.equal(pathsThrough(paths, { kind: "theme", id: "x" }).length, 2);
  assert.deepEqual(pathsThrough(paths, { kind: "human", id: "b" }), [{ human: "b", theme: null, skill: null, signals: [] }]);
});

test("A certification needs checking again after 31 days", () => {
  assert.deepEqual([null, "2026-12-01", "2026-11-30"].map((d) => checkDue(d, "2027-01-01")), [true, false, true]);
});

test("A source whose words are not in the text is still linked, by its name after the text", () => {
  const parts = linked("A made-up finding.", [{ name: "Example study", url: "https://example.com/study" }] as Parameters<typeof linked>[1]);
  assert.deepEqual(parts, [{ words: "A made-up finding." }, { words: " " }, { words: "Example study", url: "https://example.com/study" }]);
});
