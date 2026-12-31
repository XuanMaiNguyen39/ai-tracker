// The Skills page: its records, and the paths from a human skill to a theme to a technical skill. The browser uses this file too.
export type Detail = { id: number; name: string; figure: string | null; found: string; first_step: string; basis: "survey" | "not_scored"; source_name: string; source_url: string };
export type HumanSkill = { id: string; name: string; full_name: string; explanation: string; details: Detail[]; /** The signals that stress it this month. */ stressed: { signal: string; fact: string; reason: string }[] };
export type Strength = "partly_proven" | "early" | "not_scored";
export type TechnicalSkill = { id: number; name: string; figure: string | null; found: string; first_step: string; practice: string; strength: Strength; themes: string[]; /** What it rests on, by name. */ on: string[] };
export type SkillTheme = { id: string; name: string; short_name: string; area_id: string };
export type SkillLink = { human_skill_id: string; theme_id: string; skill_id: number | null; signal: string };
export type AiPeople = { id: string; area: string; ai_does: string; people_decide: string; disagreement: string; sources: { name: string; url: string; side: "supports" | "disagrees" }[] };
export type Certification = { id: number; name: string; provider: string; url: string | null; status: "open" | "restricted" | "retiring"; what_to_know: string | null; last_checked: string | null; theme_id: string; for_whom: string | null; why_now: string | null; sort_order: number };
export type SkillPage = { human: HumanSkill[]; themes: SkillTheme[]; technical: TechnicalSkill[]; links: SkillLink[]; rows: AiPeople[]; certifications: Certification[] };

export const STRENGTH: Record<Strength, { name: string; what: string }> = {
  partly_proven: { name: "partly proven", what: "The signals behind this skill look good, but are not fully proven." },
  early: { name: "early", what: "This skill rests on one signal, or on a theme with too few signals so far." },
  not_scored: { name: "not scored yet", what: "We have not judged the signal behind this skill yet." },
};
export const BASIS: Record<Detail["basis"], { name: string; what: string }> = {
  survey: { name: "Survey only.", what: "Employers say they want this, but we have no other evidence yet." },
  not_scored: { name: "Evidence: not scored yet.", what: "We have not judged this study yet." },
};

/** One step of the chart. A human skill that nothing stresses is a step of its own, with no theme and no line. */
export type Path = { human: string | null; theme: string | null; skill: number | null; signals: string[] };
export type Pick = { kind: "human" | "theme" | "skill"; id: string | number };

/** Every path that may play: a checked link with a technical skill. Signals behind the same path are listed together. */
export function skillPaths({ human, technical, links }: Parts): Path[] {
  const paths: Path[] = [];
  for (const h of human) {
    const mine = links.filter((l) => l.human_skill_id === h.id);
    if (!mine.length) paths.push({ human: h.id, theme: null, skill: null, signals: [] });
    for (const skill of technical) for (const l of mine) {
      if (l.skill_id !== skill.id) continue;
      const same = paths.find((p) => p.human === h.id && p.theme === l.theme_id && p.skill === skill.id);
      if (same) same.signals.push(l.signal);
      else paths.push({ human: h.id, theme: l.theme_id, skill: skill.id, signals: [l.signal] });
    }
  }
  return paths;
}
type Parts = { human: { id: string }[]; technical: { id: number }[]; links: SkillLink[] };

/** The paths through one chosen skill or theme. If none runs through it, it lights up on its own. */
export function pathsThrough(paths: Path[], pick: Pick | null): Path[] {
  if (!pick) return paths;
  const through = paths.filter((p) => p[pick.kind] === pick.id);
  return through.length ? through : [{ human: null, theme: null, skill: null, signals: [], [pick.kind]: pick.id }];
}

/** Older than 31 days, or never checked. */
export const checkDue = (last: string | null, today: string) => !last || (Date.parse(today) - Date.parse(last)) / 86_400_000 > 31;
