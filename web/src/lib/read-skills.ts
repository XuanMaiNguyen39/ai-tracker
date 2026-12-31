// What the Skills page reads: the fixed records, and the technical skills and links of the newest month that has any.
import { read } from "./database.ts";
import { getSignals } from "./read-signals.ts";
import type { AiPeople, Certification, SkillPage } from "./skills.ts";

/** The order of the themes down the chart. */
const AREAS = ["people", "business", "technology"];

export async function getSkills(): Promise<SkillPage | null> {
  const [page, stored] = await Promise.all([getSignals(), read(async (query) => {
    const rows = async <T = any>(sql: string) => (await query<{ row: T }>(`select to_jsonb(v) as row from (${sql}) v`)).map((r) => r.row);
    const newest = "(select max(issue_id) from pilot.technical_skills)";
    return {
      human: await rows("select * from pilot.human_skills order by sort_order"),
      technical: await rows(`select * from pilot.technical_skills where issue_id = ${newest} order by place`),
      links: await rows(`select * from pilot.skill_links where issue_id = ${newest} order by id`),
      reports: await rows("select id, firm from pilot.report_findings"),
      rows: await rows<AiPeople>("select * from pilot.ai_people order by sort_order"),
      certifications: await rows<Certification>("select * from pilot.certifications order by sort_order"),
    };
  })]);
  if (!page || !stored.human.length) return null;
  const signal = (id: string) => page.signals.find((s) => s.id === id);
  // Only a link to a signal and a theme that are still shown can be drawn
  const links = stored.links.filter((l) => signal(l.item_id) && page.themes.some((t) => t.id === l.theme_id));
  return {
    human: stored.human.map((h) => ({ ...h, stressed: links.filter((l) => l.human_skill_id === h.id).map((l) => ({ signal: signal(l.item_id)!.name, fact: signal(l.item_id)!.fact, reason: l.reason })) })),
    themes: AREAS.flatMap((area) => page.themes.filter((t) => t.area_id === area)).map(({ id, name, short_name, area_id }) => ({ id, name, short_name, area_id })),
    technical: stored.technical.map((s) => ({ id: s.id, name: s.name, figure: s.figure, found: s.what_was_found, first_step: s.first_step, practice: s.practice, strength: s.strength, themes: s.themes, on: (s.rests_on ?? []).map((id: string) => signal(id)?.name ?? stored.reports.find((r) => r.id === id)?.firm).filter(Boolean) })),
    links: links.map((l) => ({ human_skill_id: l.human_skill_id, theme_id: l.theme_id, skill_id: l.skill_id, signal: signal(l.item_id)!.name })),
    rows: stored.rows, certifications: stored.certifications,
  };
}
