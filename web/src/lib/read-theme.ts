// What one theme's page reads.
import { read } from "./database.ts";
import { getRadar } from "./read-radar.ts";
import { getSkills } from "./read-skills.ts";
import { endOf, type Fact, type ThemePage } from "./themes.ts";
import { fullDate } from "./words.ts";

export async function getTheme(id: string): Promise<ThemePage | null> {
  const radar = await getRadar();
  const theme = radar?.themes.find((t) => t.id === id);
  if (!radar || !theme) return null;
  const [skills, stored] = await Promise.all([getSkills(), read(async (query) => {
    const rows = async (sql: string) => (await query<{ row: any }>(`select to_jsonb(v) as row from (${sql}) v`, [id])).map((r) => r.row);
    return {
      more: (await rows("select deciding_reading, ends_on, from_month from pilot.themes where id = $1"))[0],
      story: (await rows("select * from pilot.theme_stories where theme_id = $1 order by from_month desc limit 1"))[0] ?? null,
      words: (await rows("select * from pilot.theme_cases where theme_id = $1"))[0] ?? null,
      facts: await rows("select * from pilot.theme_facts where theme_id = $1 order by sort_order"),
      signals: await rows("select s.*, m.points from pilot.signals s left join pilot.signal_moves m on (m.id, m.issue_id) = (s.id, s.issue_id) where s.theme_id = $1 and s.removed_in is null order by s.published desc, s.id"),
      measures: await rows("select * from pilot.measures where theme_id = $1 order by sort_order, id"),
      examples: await rows("select * from pilot.theme_examples where theme_id = $1 and from_month = (select max(from_month) from pilot.theme_examples where theme_id = $1) order by sort_order"),
      checks: await rows("select * from pilot.theme_checks where theme_id = $1 order by due_on"),
    };
  })]);
  const latest = theme.outlooks.at(-1);
  const facts = (direction: string): Fact[] => [
    ...stored.signals.filter((s) => s.direction === direction).map((s) => ({ id: `s${s.id}`, finding: s.finding, source_name: s.publisher, source_date: fullDate(s.published), source_url: s.url, points: s.points, fresh: (s.issue_id ?? `${s.published.slice(0, 7)}-01`) === radar.month, bearing: s.bearing })),
    ...stored.facts.filter((f) => f.direction === direction).map((f) => ({ id: `f${f.id}`, finding: f.finding, source_name: f.source_name, source_date: f.source_date, source_url: f.source_url, points: null, fresh: false, bearing: f.bearing })),
  ];
  const technical = skills?.technical.find((s) => s.themes.includes(id));
  const human = skills?.human.find((h) => h.id === skills.links.find((l) => l.theme_id === id)?.human_skill_id);
  return {
    id, name: theme.name, short_name: theme.short_name, meaning: theme.meaning, joined_because: theme.joined_because, joined: stored.more.from_month, area: radar.areas.find((a) => a.id === theme.area_id)!, place: theme.place,
    wording: theme.wording, plain: theme.in_plain_words, decided_by: theme.decided_by, deciding_reading: stored.more.deciding_reading, ends_on: stored.more.ends_on,
    independent: latest?.independent ?? 0, needed: radar.needed,
    chances: latest?.enough ? theme.outlooks.filter((o) => o.enough).map((o) => ({ on: endOf(o.month), percent: o.percent, low: o.low, high: o.high })) : [],
    change: latest?.enough && theme.outlooks.length > 1 ? latest.percent - latest.before : null,
    case: stored.words, story: stored.story, for: facts("supports"), against: facts("contradicts"), also: facts("neither"), measures: stored.measures, examples: stored.examples, checks: stored.checks,
    human: human ? { name: human.name, step: human.details[0]!.first_step } : null, technical: technical ? { name: technical.name, step: technical.first_step } : null,
  };
}
