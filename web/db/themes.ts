// Stores what a theme's own page needs. The theme and its prediction come from radar.ts.
import { add } from "./fill.ts";
import type { Db } from "./migrate.ts";

type Source = [name: string, date: string, url: string];
export type NewThemePage = {
  why: string; mind: string;
  /** How widely used. "level" stays out until two independent sources support it. */
  use: { level?: string; words: string; sources?: [name: string, url: string][] };
  for: { text: string; direct?: boolean; source: Source }[];
  against: { text: string; direct?: boolean; source: Source }[];
  numbers: { title: string; who: string; question: string; unit: string; source: string; weak: string; survey?: boolean; line?: number; readings: { on: string; label: string; period: string; value: number; sample: string; url: string; margin?: number }[] }[];
  examples: { kind: "company" | "competitor" | "free"; name: string; what: string; proof: number; source: Source }[];
  check?: { question: string; forecast: number; due: string };
};

/** "pages" names each theme by its short name. */
export async function addThemePages(db: Db, month: string, asked: string, themes: Map<string, string>, pages: Record<string, NewThemePage>): Promise<void> {
  for (const [short, p] of Object.entries(pages)) {
    const theme_id = themes.get(short);
    if (!theme_id) throw new Error(`No theme is called ${short}`);
    const from_month = month;
    await add(db, "theme_story", { theme_id, from_month, why_it_matters: p.why, change_our_mind: p.mind, use_level: p.use.level ?? null, use_words: p.use.words }, "theme_id");
    for (const [name, url] of p.use.sources ?? []) await add(db, "theme_use_source", { theme_id, from_month, name, url }, "theme_id");
    const facts = [...p.for.map((f) => ({ ...f, direction: "supports" })), ...p.against.map((f) => ({ ...f, direction: "contradicts" }))];
    for (const [n, f] of facts.entries()) await add(db, "theme_fact", { theme_id, sort_order: n + 1, direction: f.direction, bearing: f.direct ? "direct" : "indirect", finding: f.text, source_name: f.source[0], source_date: f.source[1], source_url: f.source[2] });
    for (const [n, m] of p.numbers.entries()) {
      const measure_id = await add(db, "measure", { theme_id, title: m.title, who_is_measured: m.who, question: m.question, unit: m.unit, source_name: m.source, weak_point: m.weak, is_survey: m.survey ?? true, line: m.line ?? null, sort_order: n + 1 });
      for (const r of m.readings) await add(db, "measure_reading", { measure_id, read_on: r.on, label: r.label, period: r.period, value: r.value, sample: r.sample, url: r.url, margin: r.margin ?? null }, "measure_id");
    }
    for (const [n, e] of p.examples.entries()) await add(db, "theme_example", { theme_id, from_month, sort_order: n + 1, kind: e.kind, name: e.name, what: e.what, proof: e.proof, source_name: e.source[0], source_date: e.source[1], source_url: e.source[2] });
    if (p.check) await add(db, "theme_check", { theme_id, question: p.check.question, forecast: p.check.forecast, asked_on: asked, due_on: p.check.due });
  }
}
