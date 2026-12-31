import assert from "node:assert/strict";
import { test } from "node:test";
import { RATING_RULES } from "../db/rating.ts";
import { byImportance, chartLines, chartX, chartY, NARROW, placeDots, WIDE, type Judged } from "../src/lib/signals.ts";

const signal = (id: string, rice: number, need_score: number, level: Judged["rating"]["level"] = "watch") => ({ id, name: `Signal ${id}`, kind: "opportunity", rating: { rice, need_score, level, impact: 1 } }) as unknown as Judged;

test("The chart's lines agree with the rule: a score on a line is on its better side", () => {
  for (const c of [WIDE, NARROW]) {
    const lines = chartLines(RATING_RULES, c);
    const { look_closer, watch, act_now } = RATING_RULES.lines;
    assert.ok(chartX(look_closer.rice, c) > lines.look && chartX(watch.rice, c) > lines.watch && chartY(act_now.need, c) < lines.act);
    assert.ok(chartX(look_closer.rice * 0.7, c) < lines.look && chartY(act_now.need - 0.5, c) > lines.act);
  }
});

test("Dots with the same score stay apart, inside the chart and on their own side of every line", () => {
  for (const c of [WIDE, NARROW]) {
    const many = Array.from({ length: 9 }, (_, n) => signal(String(n), 6, 7.2));
    const dots = placeDots(many, RATING_RULES, c);
    const lines = chartLines(RATING_RULES, c);
    for (const [n, a] of dots.entries()) {
      assert.ok(a.x > c.box.left && a.x < c.box.right && a.y > c.box.top && a.y < c.box.bottom);
      assert.equal(a.x > lines.look, chartX(6, c) > lines.look);
      assert.equal(a.y < lines.act, chartY(7.2, c) < lines.act);
      for (const b of dots.slice(n + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= c.size - 0.01);
    }
    assert.deepEqual(placeDots(many, RATING_RULES, c), dots, "the server and the browser must agree");
  }
});

test("Signals run from the most important: level, then RICE, then need", () => {
  const list = [signal("a", 2, 9), signal("b", 6, 6, "look_closer"), signal("c", 4, 7), signal("d", 4, 8), signal("e", 6, 8, "act_now")];
  assert.deepEqual(list.sort(byImportance).map((s) => s.id), ["e", "b", "d", "c", "a"]);
});
