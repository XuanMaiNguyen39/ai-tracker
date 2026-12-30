import assert from "node:assert/strict";
import { test } from "node:test";
import { allowedResult, displayPoints, LABELS, QUESTIONS, score, settle, VERSION_1, type Levels } from "../src/lib/scoring.ts";

const levels = (...n: number[]) => Object.fromEntries(QUESTIONS.map((q, i) => [q, n[i]])) as Levels;

// The eight acceptance cases from the specification's "Data and pipeline" tab.
// Levels: result, proof, scale, durability, repeatability.
const CASES = [
  ["1 mixed evidence, higher proof", [2, 4, 3, 2, 2], 67.5, 68, "Promising", []],
  ["2 mixed evidence", [2, 3, 3, 2, 2], 61.25, 61, "Promising", []],
  ["3 one strong result", [3, 2, 2, 2, 1], 55, 55, "Promising", []],
  ["4 early, widely sold", [1, 1, 3, 1, 1], 35, 35, "Watch", []],
  ["5 just announced", [0, 1, 1, 0, 0], 11.25, 11, "Unproven", []],
  ["6 strong proof, no result", [0, 4, 4, 4, 4], 70, 70, "Watch", ["result"]],
  ["7 strong proof, only time saved", [1, 4, 4, 4, 4], 77.5, 78, "Promising", ["result"]],
  ["8 large vendor claim", [4, 1, 4, 4, 4], 81.25, 81, "Watch", ["proof"]],
] as const;

for (const [name, given, points, shown, label, heldBy] of CASES) {
  test(`score case ${name}`, () => {
    const got = score(levels(...given), VERSION_1);
    assert.deepEqual(got, { points, label, heldBy });
    assert.equal(displayPoints(got.points), shown);
  });
}

test("over all 3,125 combinations, Gold always has a business result and proof", () => {
  let count = 0;
  let stoppedByResult = 0;
  for (let n = 0; n < 5 ** 5; n++) {
    const given = levels(...[625, 125, 25, 5, 1].map((unit) => Math.floor(n / unit) % 5));
    const got = score(given, VERSION_1);
    count++;
    if (got.label === "Gold") assert.ok(got.points >= 70 && given.proof >= 3 && given.result >= 2);
    if (given.proof >= 3 && got.points >= 70 && given.result < 2) stoppedByResult++;
  }
  assert.equal(count, 3125);
  assert.equal(stoppedByResult, 11); // the number of loopholes the specification says version 1 closes
});

test("a Gold candidate is held unless a blind score agrees", () => {
  const gold = score(levels(4, 4, 4, 4, 4), VERSION_1); // 100
  const near = score(levels(4, 4, 4, 4, 0), VERSION_1); // 90, exactly 10 apart
  const far = score(levels(4, 4, 4, 3, 0), VERSION_1); // 86.25
  const justGold = score(levels(2, 3, 4, 3, 3), VERSION_1); // 72.5
  const short = score(levels(2, 4, 3, 2, 2), VERSION_1); // 67.5, within 10 points but Promising
  assert.equal(justGold.label, "Gold");
  assert.equal(settle(gold, near, VERSION_1).label, "Gold");
  assert.equal(settle(gold, far, VERSION_1).label, "Promising");
  assert.match(settle(justGold, short, VERSION_1).heldReason!, /falls short/);
  assert.match(settle(gold, undefined, VERSION_1).heldReason!, /missing/);
  assert.deepEqual(settle(short, undefined, VERSION_1), { label: "Promising", heldReason: null });
});

test("funding and platform data never raise Result", () => {
  assert.equal(allowedResult(3, ["funding", "platform_data"]), 0);
  assert.equal(allowedResult(3, ["funding", "filing"]), 3);
  assert.equal(allowedResult(2, []), 0);
});

test("levels outside 0 to 4 are refused, and labels run lowest to highest", () => {
  for (const bad of [-1, 5, 2.5, NaN]) assert.throws(() => score(levels(bad, 2, 2, 2, 2), VERSION_1));
  assert.deepEqual([...LABELS], ["Unproven", "Watch", "Promising", "Gold"]);
});
