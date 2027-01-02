/** Where dots go and which months the timeline has. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { angle, distance, EDGE, makeStops, names, outlookAt, RINGS, type Milestone, type Theme } from "../src/lib/radar.ts";

const outlook = (month: string, percent: number) => ({ month, percent, before: percent, low: percent, high: percent, independent: 5, enough: true });
const milestone = (month: string, state: Milestone["state"], more = {}) => ({ id: 1, theme_id: "a", month, date_words: null, item_id: null, name: "x", state, question: null, what: "x", rank: 1, ...more }) as Milestone;

test("a higher chance is always closer to the centre, inside its own ring", () => {
  for (let p = 16; p <= 90; p++) assert.ok(distance(p) < distance(p - 1));
  const ringAt = (p: number) => RINGS.find((r) => Math.floor(distance(p)) <= r.edge)!.name;
  assert.deepEqual([95, 60, 59, 40, 39, 5].map(ringAt), ["Likely", "Likely", "Uncertain", "Uncertain", "Unlikely", "Unlikely"]);
  assert.ok(distance(5) + 6 <= EDGE);
});

test("every place on the radar is its own, and names go down each side in order", () => {
  const all = [1, 2, 3].flatMap((area) => [1, 2, 3, 4, 5].map((place) => ({ degrees: angle(area, place) })));
  assert.equal(new Set(all.map((d) => d.degrees)).size, 15);
  for (const side of ["left", "right"]) {
    const column = names(all).filter((d) => d.side === side);
    assert.deepEqual(column.map((d) => d.y), column.map((d) => d.y).sort((a, b) => a - b));
  }
});

test("dots stay still in the months before the first outlook, and ahead they stay where they are today", () => {
  const theme = { outlooks: [outlook("2026-12-01", 70), outlook("2027-01-01", 74)] } as Theme;
  assert.deepEqual(["2026-09-01", "2026-11-01", "2026-12-01", "2027-01-01", "2027-12-01"].map((m) => outlookAt(theme, m)!.percent), [70, 70, 70, 74, 74]);
});

test("the timeline holds twelve months at most, then the dated events ahead", () => {
  const stops = makeStops([milestone("2025-12-01", "happened"), milestone("2026-01-01", "happened"), milestone("2026-12-01", "happened"), milestone("2026-12-01", "happened"), milestone("2027-12-01", "coming"), milestone("2027-10-01", "coming", { date_words: "Late 2027" })], new Set(["2026-12-01"]), "2026-12-01");
  assert.deepEqual(stops.map((s) => [s.month, s.coming, s.milestones.length]), [["2026-01-01", false, 1], ["2026-12-01", false, 2], ["2027-10-01", true, 1], ["2027-12-01", true, 1]]);
});
