// What the Ideas page reads: the paths of the newest month that has any, and every signal to start your own from.
import { read } from "./database.ts";
import { ANGLES, type BestIdea, type Choice, type Compared, type IdeaSignal, type PathIdea } from "./ideas.ts";
import { getSignals } from "./read-signals.ts";
import { byImportance, isJudged, type Signal } from "./signals.ts";
import { levelName } from "./rating.ts";

export async function getIdeas(): Promise<{ sample: boolean; signals: IdeaSignal[]; best: BestIdea[]; compared: Compared; choices: Choice[]; themes: string[] }> {
  const [page, stored] = await Promise.all([getSignals(), read(async (query) => {
    const rows = async <T = any>(sql: string) => (await query<{ row: T }>(`select to_jsonb(v) as row from (${sql}) v`)).map((r) => r.row);
    const newest = "(select max(issue_id) from pilot.idea_signals)";
    return {
      signals: await rows(`select s.*, i.short_name from pilot.idea_signals s join pilot.items i on i.id = s.item_id where s.issue_id = ${newest} order by s.place`),
      paths: await rows<PathIdea>(`select * from pilot.idea_paths where issue_id = ${newest}`),
      best: await rows<BestIdea>(`select * from pilot.best_ideas where issue_id = ${newest} order by rank`),
    };
  })]);
  const themeName = (s?: Signal) => page?.themes.find((t) => t.id === s?.themes[0])?.name ?? "Other";
  const level = (s?: Signal) => (page && s && isJudged(s) ? levelName(s.rating.level, s.kind, s.rating.impact, page.rules) + (s.rating.needs_proof ? ", needs proof" : "") : "Not judged yet");
  const known = page?.signals ?? [];
  const order = [...known.filter(isJudged).sort(byImportance), ...known.filter((s) => !isJudged(s))];
  const shown = stored.signals.filter((s) => s.place !== null), nameOf = (id: string): string => stored.signals.find((s) => s.item_id === id)!.short_name;
  // An idea can have joined one whose signal is no longer on the page. Its reason then names that signal, so it stands alone.
  for (const p of stored.paths) {
    const into = p.merged_into && stored.paths.find((q) => q.id === p.merged_into);
    if (into && !shown.some((s) => s.item_id === into.item_id)) p.outcome_note = `Joined with an idea from ${nameOf(into.item_id)}, a signal we no longer show.`;
  }
  return {
    sample: shown.some((s) => s.sample),
    signals: shown.map((s) => {
      const about = known.find((k) => k.id === s.item_id);
      return { id: s.item_id, name: s.short_name, kind: about?.kind ?? null, level: level(about), hollow: Boolean(about?.rating?.needs_proof), theme: themeName(about), question: s.question, ideas: ANGLES.map((a) => stored.paths.find((p) => p.item_id === s.item_id && p.angle === a)!) };
    }),
    best: stored.best,
    compared: {
      total: stored.paths.length, signals: stored.signals.length, fresh: stored.signals.filter((s) => !s.sample).map((s) => s.short_name),
      close: stored.paths.filter((p) => p.outcome === "kept" && !p.rank && (p.example_points ?? 0) > 0).sort((a, b) => b.example_points! - a.example_points!).map((p) => ({ name: p.name, signal: nameOf(p.item_id), points: p.example_points! })),
      aside: stored.signals.filter((s) => s.set_aside).map((s) => ({ name: s.short_name, why: s.set_aside })),
    },
    choices: order.map((s) => ({ id: s.id, name: s.name, fact: s.fact, kind: s.kind, level: level(s), theme: themeName(s) })),
    themes: [...(page?.themes.map((t) => t.name) ?? []), ...(known.some((s) => themeName(s) === "Other") ? ["Other"] : [])],
  };
}
