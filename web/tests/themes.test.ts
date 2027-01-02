/** The sums behind a theme's page. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { aChance, chanceLine, chart, heading, endOf, longest, radius, record, shown, type Check, type Measure } from "../src/lib/themes.ts";

const shape = { left: 180, right: 1066, top: 20, unit: 2.6 };

test("The chart starts with one point, sits in the right band, and only leads to the closing day", () => {
  const { dots, end } = chart([{ on: "2026-12-31", percent: 70, low: 70, high: 70 }], "2027-12-31", shape);
  assert.equal(dots.length, 1);
  assert.deepEqual([dots[0]!.x, dots[0]!.y], [180, 98]);
  assert.deepEqual(end, { x: 1066, y: 98 }); // level with today: no rise or fall is suggested
});

test("Later points move right in step with the calendar, and the range spans its two values", () => {
  const { dots } = chart([{ on: "2026-12-31", percent: 50, low: 50, high: 50 }, { on: "2027-07-01", percent: 60, low: 55, high: 66 }], "2027-12-31", shape);
  assert.ok(Math.abs(dots[1]!.x - (180 + 886 * (182 / 365))) < 0.01);
  assert.ok(dots[1]!.high_y < dots[1]!.y && dots[1]!.y < dots[1]!.low_y);
});

test("A dot sits in the ring its chance belongs to", () => {
  assert.ok(radius(60) <= 115 && radius(59) > 115 && radius(40) <= 169 && radius(39) > 169 && radius(5) < 250);
});

test("Bars share one scale with the line we predict, and units read naturally", () => {
  assert.equal(longest({ readings: [{ value: 24 }], line: 30, unit: "%" } as Measure), 45);
  assert.equal(longest({ readings: [{ value: 80 }], line: 60, unit: "%" } as Measure), 96); // never wider than its box
  assert.deepEqual([shown(24.7, "%"), shown(209, "$ billion"), shown(1.9, " points"), shown(1, "number")], ["24.7%", "$209 billion", "1.9 points", "1"]);
  assert.equal(endOf("2027-02-01"), "2027-02-28");
});

test("Our record counts only questions that were decided", () => {
  const check = (forecast: number, answer: Check["answer"]) => ({ forecast, answer }) as Check;
  assert.equal(record([check(0.6, null), check(0.6, "void")]), null);
  const r = record([check(0.8, "yes"), check(0.6, "no")])!;
  assert.equal(r.answered, 2);
  assert.ok(Math.abs(r.error - 0.2) < 1e-9);
});

test("A chance is said in plain words, and a doubtful prediction is called a test", () => {
  assert.equal(chanceLine(70), "We give this a 70% chance.");
  assert.equal(chanceLine(80), "We give this an 80% chance.");
  assert.deepEqual([8, 11, 18, 70, 85, 90].map(aChance), ["an 8% chance", "an 11% chance", "an 18% chance", "a 70% chance", "an 85% chance", "a 90% chance"]);
  assert.equal(chanceLine(50), "We give this a 50% chance, so it could go either way.");
  assert.equal(chanceLine(20), "We give this only a 20% chance, so we do not expect it to happen.");
  assert.deepEqual([heading(20), heading(40), heading(null)].map((h) => h.split(",")[0]), ["What we are testing", "Our prediction", "Our prediction"]);
});
