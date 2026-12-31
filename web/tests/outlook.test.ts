// The outlook sum: every worked example in the specification's "Radar method" tab, and the rules around them.
import assert from "node:assert/strict";
import { test } from "node:test";
import versions from "../../generated/outlook.json" with { type: "json" };
import { howWidelyUsed, moved, outlook, ring, type Direction, type Month, type Rules, type Signal } from "../src/lib/outlook.ts";

const rules: Rules = versions.v1;
let made = 0;
const s = (direction: Direction, proof: number, more: Partial<Signal> = {}): Signal => ({ id: `s${++made}`, origin: `o${made}`, bearing: "direct", direction, proof, ...more });
const yes = (proof: number, more?: Partial<Signal>) => s("supports", proof, more);
const no = (proof: number, more?: Partial<Signal>) => s("contradicts", proof, more);
const run = (start: number, months: Omit<Month, "rules">[], background?: Signal[]) => outlook(start / 100, months.map((m) => ({ rules, ...m })), "test", background);
const shown = (start: number, ...months: Omit<Month, "rules">[]) => run(start, months).map((step) => Math.round(step.after * 1000) / 10);

test("the nine one-month examples", () => {
  assert.deepEqual(shown(60, { signals: [yes(3)] }), [73]);
  assert.deepEqual(shown(60, { signals: [yes(3, { origin: "one" }), yes(3, { origin: "one" })] }), [73]);
  assert.deepEqual(shown(60, { signals: [yes(3), yes(2), no(2)] }), [73]);
  assert.deepEqual(shown(50, { signals: [yes(4), yes(4), yes(4), yes(4)] }), [80]);
  assert.deepEqual(shown(90, { signals: [yes(4)] }), [95]);
  assert.deepEqual(shown(50, { signals: [1, 1, 1, 1, 1].map((p) => yes(p)) }), [54.5]);
  assert.deepEqual(shown(60, { signals: [no(4)] }), [37.5]);
  assert.deepEqual(shown(60, { signals: [yes(3, { bearing: "indirect" })] }), [66.8]);
  assert.deepEqual(shown(60, { signals: [] }), [60]);
});

test("the four examples about something already counted", () => {
  const again = { origin: "study" };
  assert.deepEqual(shown(60, { signals: [yes(2, again)] }, { signals: [yes(3, again)] }), [66.1, 73]);
  assert.deepEqual(shown(60, { signals: [yes(2, again)] }, { signals: [no(3, again)] }), [66.1, 45.5]);
  const study = yes(3);
  assert.deepEqual(shown(60, { signals: [study] }, { signals: [], removed: [study.id] }), [73, 60]);
  const four = [yes(4), yes(4), yes(4), yes(4)];
  assert.deepEqual(shown(50, { signals: four }, { signals: [], removed: [four[0]!.id] }), [80, 73.9]);
});

test("the architect's worked example, with its range", () => {
  const [step] = run(40, [{ signals: [yes(4), yes(3), yes(2), yes(1), no(3)] }]);
  assert.equal(Math.round(step!.after * 100), 70);
  assert.ok(step!.low < 0.5 && step!.high > step!.after, `${step!.low} to ${step!.high}`);
  assert.deepEqual(run(40, [{ signals: [] }])[0]!.low, 0.4);
});

test("a repeat, a weaker report or a tie moves nothing, even after a ceiling", () => {
  const four = [1, 2, 3, 4].map((n) => yes(4, { origin: `big${n}` }));
  assert.deepEqual(shown(50, { signals: four }, { signals: [yes(4, { origin: "big1" }), yes(2, { origin: "big2" })] }), [80, 80]);
  const [, tie] = run(60, [{ signals: [yes(3, { origin: "x" })] }, { signals: [no(3, { origin: "x" })] }]);
  assert.deepEqual([tie!.before, tie!.after, tie!.undecided, tie!.independent], [tie!.after, tie!.before, ["x"], 1]);
  const [same] = run(60, [{ signals: [yes(3, { origin: "x" }), no(3, { origin: "x" })] }]);
  assert.deepEqual([same!.after, same!.undecided, same!.independent], [0.6, ["x"], 0]);
});

test("rejecting one report of a study falls back to the next strongest", () => {
  const strong = yes(4, { origin: "x" });
  assert.deepEqual(shown(60, { signals: [strong, yes(3, { origin: "x" })] }, { signals: [], removed: [strong.id] }), [78.9, 73]);
});

test("a company measuring its own product is held by the vendor ceiling", () => {
  assert.deepEqual(shown(50, { signals: [yes(3, { vendor: true })] }), [54.5]);
  const [step] = run(50, [{ signals: [yes(3, { vendor: true }), yes(3)] }]);
  assert.deepEqual(step!.hit, ["vendor ceiling"]);
  assert.deepEqual(step!.effects.map((e) => [e.factor.toFixed(2), e.applied.toFixed(2)]), [["1.80", "1.20"], ["1.80", "1.80"]]);
});

test("the fifth independent signal switches the outlook on", () => {
  const steps = run(50, [{ signals: [yes(1), yes(1), yes(1), yes(0), s("neither", 4)] }, { signals: [yes(2)] }, { signals: [no(2)] }]);
  assert.deepEqual(steps.map((step) => [step.independent, step.enough]), [[3, false], [4, false], [5, true]]);
});

test("evidence behind the starting outlook counts towards the five but moves nothing twice", () => {
  const known = [1, 2, 3, 4, 5].map((n) => yes(2, { origin: `old${n}` }));
  const steps = run(60, [{ signals: [] }, { signals: [yes(2, { origin: "old1" })] }, { signals: [yes(3, { origin: "old1" })] }], known);
  assert.deepEqual(steps.map((step) => [Math.round(step.after * 1000) / 10, step.independent, step.enough]), [[60, 5, true], [60, 5, true], [67.5, 5, true]]);
});

test("the same evidence always gives the same range, and outlooks stay between 5% and 95%", () => {
  const months = [{ signals: [yes(3), no(2), yes(2)] }];
  const same = months[0]!.signals;
  assert.deepEqual(run(60, [{ signals: same }]), run(60, [{ signals: same }]));
  for (const make of [yes, no]) for (const step of run(50, Array.from({ length: 6 }, () => ({ signals: [make(4), make(4), make(4)] })))) {
    assert.ok(step.low >= 0.05 && step.high <= 0.95 && step.low <= step.after && step.after <= step.high);
  }
});

test("rings, use and measures", () => {
  assert.deepEqual([0.595, 0.594, 0.395, 0.39].map(ring), ["Likely", "Uncertain", "Uncertain", "Unlikely"]);
  const use = (...levels: number[][]) => howWidelyUsed(levels.map(([scale, proof], n) => ({ origin: `${n}`, scale: scale!, proof: proof! })));
  assert.equal(use([4, 3], [3, 2], [2, 2]), "Spreading");
  assert.equal(use([4, 1], [2, 2]), null);
  assert.equal(use([0, 2], [1, 3]), "Emerging");
  assert.equal(moved({ value: 20, margin: 1 }, { value: 21, margin: 1 }), false);
  assert.equal(moved({ value: 20, margin: 1 }, { value: 22, margin: 1 }), true);
  assert.equal(moved({ value: 20, margin: null }, { value: 40, margin: 1 }), false);
});
