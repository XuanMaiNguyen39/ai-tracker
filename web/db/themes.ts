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

type Link = { name: string; url: string };
/** The short page. Its facts are for reading, and never count as signals. */
export type ThemeCase = {
  why: string; impact: string; evidence: { side: "towards" | "against" | "background"; text: string; date: string; sources: Link[] }[];
  today: string; today_date: string; today_sources: Link[]; prediction: string; decided_by: string;
};
type Given = { source_name: string; source_date: string; source_url: string; more_sources?: Link[] };
/** The shape the research file uses. */
export type CaseFile = { themes: ({ id: string; short_name: string; today_source: Given; evidence: (Given & { side: ThemeCase["evidence"][number]["side"]; text: string })[] } & Pick<ThemeCase, "why" | "impact" | "today" | "prediction" | "decided_by">)[] };
/** A wrong fact or reading is retired, and its corrected copy takes its place. */
export type Fix = { why: string } & ({ fact: string; /** Left out when the fact is only taken out. */ finding?: string; source?: Source } | { measure: string; label: string; to: { label: string; period: string; read_on: string } });

export async function addCases(db: Db, on: string, file: CaseFile, fixes: Fix[] = []): Promise<number> {
  const links = (g: Given) => [{ name: g.source_name, url: g.source_url }, ...(g.more_sources ?? [])];
  for (const t of file.themes) {
    if (!(await db.query("select from theme where id = $1 and short_name = $2", [t.id, t.short_name])).rows.length) throw new Error(`${t.id} is not called ${t.short_name}`);
    await add(db, "theme_case", {
      theme_id: t.id, written_on: on, why: t.why, impact: t.impact, evidence: JSON.stringify(t.evidence.map((e) => ({ side: e.side, text: e.text, date: e.source_date, sources: links(e) }))),
      today: t.today, today_date: t.today_source.source_date, today_sources: JSON.stringify(links(t.today_source)), prediction: t.prediction, decided_by: t.decided_by,
    });
  }
  const one = async (what: string, sql: string, value: string) => {
    const { rows } = await db.query<{ id: number }>(sql, [value]);
    if (rows.length !== 1) throw new Error(`Expected one record for "${what}", and found ${rows.length}`);
    return rows[0]!.id;
  };
  for (const f of fixes) {
    const retire = (record_type: string, record_id: number) => add(db, "retired", { record_type, record_id, why: f.why, retired_on: on }, "record_id");
    if ("fact" in f) {
      const id = await one(f.fact, "select id from pilot.theme_facts where finding = $1", f.fact);
      await retire("theme_fact", id);
      if (!f.finding) continue;
      await db.query(`insert into theme_fact (theme_id, sort_order, direction, bearing, finding, source_name, source_date, source_url)
        select theme_id, (select max(sort_order) + 1 from theme_fact where theme_id = f.theme_id), direction, bearing, $2, coalesce($3, source_name), coalesce($4, source_date), coalesce($5, source_url) from theme_fact f where id = $1`, [id, f.finding, ...(f.source ?? [null, null, null])]);
    } else {
      const id = await one(f.measure, "select id from pilot.measures where title = $1", f.measure);
      await retire("measure", id);
      const { rows: [copy] } = await db.query<{ id: number }>(`insert into measure (theme_id, who_is_measured, question, unit, source_id, title, source_name, weak_point, is_survey, line, sort_order)
        select theme_id, who_is_measured, question, unit, source_id, title, source_name, weak_point, is_survey, line, sort_order from measure where id = $1 returning id`, [id]);
      await db.query(`insert into measure_reading (measure_id, read_on, label, period, value, sample, url, margin)
        select $2, case when label = $3 then $4::date else read_on end, case when label = $3 then $5 else label end, case when label = $3 then $6 else period end, value, sample, url, margin from measure_reading where measure_id = $1`, [id, copy!.id, f.label, f.to.read_on, f.to.label, f.to.period]);
      if (!(await db.query("select from measure_reading where measure_id = $1 and label = $2", [copy!.id, f.to.label])).rows.length) throw new Error(`${f.measure} has no reading called ${f.label}`);
    }
  }
  return file.themes.length;
}
