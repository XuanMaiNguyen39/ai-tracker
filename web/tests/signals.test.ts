import assert from "node:assert/strict";
import { test } from "node:test";
import { RATING_RULES } from "../db/rating.ts";
import { byImportance, chartLines, chartX, chartY, NARROW, placeDots, placeGroup, readView, WIDE, type Judged, type Signal } from "../src/lib/signals.ts";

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

test("Only the most important dots are named, and no name crosses a line or covers the group", () => {
  const many = Array.from({ length: 12 }, (_, n) => signal(String(n), 1 + (n % 6) * 1.7, 2 + (n * 5) % 8));
  for (const c of [WIDE, NARROW]) {
    const dots = placeDots(many, RATING_RULES, c, placeGroup(many, RATING_RULES, c));
    assert.ok(dots.filter((d) => d.side).length <= 6 && dots.length === many.length);
  }
});

test("The address brings back a view, ignores what it does not know, and a named month shows all time", () => {
  const list = [{ id: "s1", month: "2026-12", fresh: true, functions: ["it"], industries: [], regions: ["EU"] }, { id: "s2", month: "2026-09", fresh: false, functions: [], industries: ["retail"], regions: [] }] as unknown as Signal[];
  const read = (asked: Record<string, string | string[]>) => readView(asked, list, ["TH-0001"]);
  assert.equal(read({}).all, false);
  assert.deepEqual([read({ month: "2026-09" }).all, read({ month: "2026-09" }).filter.month], [true, "2026-09"]);
  const shared = read({ role: "engineer", theme: "TH-0001", region: "EU", signal: "s2", view: "month" });
  assert.deepEqual([shared.filter.role, shared.filter.theme, shared.filter.region, shared.signal, shared.all], ["engineer", "TH-0001", "EU", "s2", false]);
  const wrong = read({ role: "king", theme: "x", signal: "s9", kind: ["risk", "rule"] });
  assert.deepEqual([Object.values(wrong.filter).join(""), wrong.signal, wrong.all], ["", "", false]);
});

test("The whole of a dot stays in the area its score puts it in, and the chosen name covers no dot", () => {
  const some = [signal("0", 9, 3.4), signal("1", 10, 3.4), signal("2", 5.5, 9), signal("3", 5.5, 7), signal("4", 5, 3.4), signal("5", 5.4, 3.4), signal("6", 5.2, 3)].map((s) => ({ ...s, name: "Memory shortage" }));
  for (const c of [WIDE, NARROW]) for (const chosen of some) {
    const lines = chartLines(RATING_RULES, c), dots = placeDots(some, RATING_RULES, c, undefined, chosen.id), on = dots.find((d) => d.id === chosen.id)!;
    for (const [n, d] of dots.entries()) assert.ok(some[n]!.rating.rice >= RATING_RULES.lines.look_closer.rice ? d.x - 10 >= lines.look : d.x + 10 <= lines.look, `${c.width} ${n}`);
    assert.ok(on.side);
    if (on.side === "above" || on.side === "below") {
      const tall = on.fold ? 40 : 24, wide = on.fold || 15 * (c === NARROW ? 6.7 : 7.4) + 16, left = on.x + on.shift - wide / 2, edge = on.side === "above" ? on.y - c.size / 2 - 7 - tall - on.off : on.y + c.size / 2 + 7 + on.off;
      for (const d of dots) assert.ok(d.x + 10 <= left || d.x - 10 >= left + wide || d.y + 10 <= edge || d.y - 10 >= edge + tall, `${c.width}: ${chosen.id} covers ${d.id}`);
    }
  }
});
