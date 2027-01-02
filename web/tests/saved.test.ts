import assert from "node:assert/strict";
import { test } from "node:test";
import { CATEGORIES, REASONS, withChange, type Saved } from "../src/lib/saved.ts";

test("Each signal has one category, a change touches only that signal, and no category takes it off", () => {
  const before: Saved = { a: "star", b: "no" };
  assert.deepEqual(withChange(before, "a", "idea"), { a: "idea", b: "no" });
  assert.deepEqual(withChange(before, "c", "star"), { a: "star", b: "no", c: "star" });
  assert.deepEqual(withChange(before, "a", null), { b: "no" });
  assert.deepEqual(before, { a: "star", b: "no" });
});

test("The saved list runs from big ideas to signals ruled out, and Interesting is never asked", () => {
  assert.deepEqual(CATEGORIES, ["idea", "proof", "star", "no"]);
  assert.deepEqual(REASONS, ["idea", "proof", "no"]);
});
