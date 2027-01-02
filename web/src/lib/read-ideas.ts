// What the Ideas page reads: the ideas of the newest month a visitor can choose from, how each was made, and every signal to start your own from.
import { read } from "./database.ts";
import { ANGLES, type Choice, type IdeaOption, type IdeaSignal, type PathIdea } from "./ideas.ts";
import { getSignals } from "./read-signals.ts";
import { byImportance, isJudged, type Signal } from "./signals.ts";
import { levelName } from "./rating.ts";

export async function getIdeas(): Promise<{ sample: boolean; signals: IdeaSignal[]; choices: Choice[]; themes: string[] }> {
  const [page, stored] = await Promise.all([getSignals(), read(async (query) => {
    const rows = async <T = any>(sql: string) => (await query<{ row: T }>(`select to_jsonb(v) as row from (${sql}) v`)).map((r) => r.row);
    const newest = "(select max(issue_id) from pilot.idea_options)";
    return {
      signals: await rows(`select s.*, i.short_name from pilot.idea_signals s join pilot.items i on i.id = s.item_id where s.issue_id = ${newest} order by s.place`),
      paths: await rows<PathIdea>(`select * from pilot.idea_paths where issue_id = ${newest}`),
      options: await rows<IdeaOption>(`select * from pilot.idea_options where issue_id = ${newest} order by place, id`),
    };
  })]);
  const themeName = (s?: Signal) => page?.themes.find((t) => t.id === s?.themes[0])?.name ?? "Other";
  const level = (s?: Signal) => (page && s && isJudged(s) ? levelName(s.rating.level, s.kind, s.rating.impact, page.rules) + (s.rating.needs_proof ? ", needs proof" : "") : "Not judged yet");
  const known = page?.signals ?? [];
  const order = [...known.filter(isJudged).sort(byImportance), ...known.filter((s) => !isJudged(s))];
  const shown = stored.signals.filter((s) => s.place !== null);
  return {
    sample: shown.some((s) => s.sample),
    signals: shown.map((s) => {
      const about = known.find((k) => k.id === s.item_id);
      return { id: s.item_id, name: s.short_name, kind: about?.kind ?? null, level: level(about), hollow: Boolean(about?.rating?.needs_proof), theme: themeName(about), question: s.question, ideas: ANGLES.map((a) => stored.paths.find((p) => p.item_id === s.item_id && p.angle === a)!), options: stored.options.filter((o) => o.item_id === s.item_id) };
    }),
    choices: order.map((s) => ({ id: s.id, name: s.name, fact: s.fact, kind: s.kind, level: level(s), theme: themeName(s) })),
    themes: [...(page?.themes.map((t) => t.name) ?? []), ...(known.some((s) => themeName(s) === "Other") ? ["Other"] : [])],
  };
}
