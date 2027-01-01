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
  partly_proven: { name: "partly proven", what: "The signal behind this skill looks good, but is not fully proven." },
  early: { name: "early", what: "This skill rests on one signal, or on signals with little proof so far." },
  not_scored: { name: "not scored yet", what: "We have not judged the signal behind this skill yet." },
};
export const BASIS: Record<Detail["basis"], { name: string; what: string }> = {
  survey: { name: "Survey only.", what: "Employers say they want this, but we have no other evidence yet." },
  not_scored: { name: "Evidence: not scored yet.", what: "We have not judged the signal behind this skill yet." },
};

/** The words in "AI and people" that open each source. A source without words here is named after the text instead. */
const PHRASES: Record<string, string> = {
  "https://arxiv.org/html/2510.01474v3": "within one point of legal experts", "https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-14": "EU law",
  "https://arxiv.org/html/2511.13860v1": "6.5 times as many real threats a minute", "https://www.cyber.gov.au/sites/default/files/2026-05/careful_adoption_of_agentic_ai_services.pdf": "Cyber agencies of five countries",
  "https://arxiv.org/pdf/2506.08249": "flawed tables", "https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-10": "EU law",
  "https://arxiv.org/html/2501.12862v1": "73% of AI-written tests", "https://arxiv.org/pdf/2109.05067": "41 oversight policies",
  "https://arxiv.org/pdf/2607.27553": "scored higher", "https://pmc.ncbi.nlm.nih.gov/articles/PMC12872445/": "a person’s empathy",
};
/** A text cut into plain words and links, with any source left over at the end. */
export function linked(text: string, sources: AiPeople["sources"]): { words: string; url?: string }[] {
  const found = sources.map((s) => ({ url: s.url, words: PHRASES[s.url] ?? "", at: PHRASES[s.url] ? text.indexOf(PHRASES[s.url]!) : -1 }));
  const parts: { words: string; url?: string }[] = [];
  let from = 0;
  for (const f of found.filter((x) => x.at >= 0).sort((a, b) => a.at - b.at)) { if (f.at < from) continue; parts.push({ words: text.slice(from, f.at) }, { words: f.words, url: f.url }); from = f.at + f.words.length; }
  parts.push({ words: text.slice(from) });
  for (const s of sources) if (!parts.some((p) => p.url === s.url)) parts.push({ words: " " }, { words: s.name, url: s.url });
  return parts.filter((p) => p.words);
}

/** One step of the chart. A human skill that nothing stresses is a step of its own, with no theme and no line. */
export type Path = { human: string | null; theme: string | null; skill: number | null; signals: string[] };
export type Pick = { kind: "human" | "theme" | "skill"; id: string | number };

/** Every path that may play: a checked link with a technical skill. Signals behind the same path are listed together.
    With "unfinished", links to a theme that has no technical skill yet are there too, for when a visitor chooses one thing. */
export function skillPaths({ human, technical, links }: Parts, unfinished = false): Path[] {
  const paths: Path[] = [];
  for (const h of human) {
    const mine = links.filter((l) => l.human_skill_id === h.id);
    if (!mine.length) paths.push({ human: h.id, theme: null, skill: null, signals: [] });
    for (const skill of [...technical.map((s) => s.id), ...(unfinished ? [null] : [])]) for (const l of mine) {
      if (l.skill_id !== skill) continue;
      const same = paths.find((p) => p.human === h.id && p.theme === l.theme_id && p.skill === skill);
      if (same) same.signals.push(l.signal);
      else paths.push({ human: h.id, theme: l.theme_id, skill, signals: [l.signal] });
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
