// Stores the ideas of one month, each with the whole path behind it. The order of the best guesses is in src/lib/ideas.ts.
import { ANGLES, rankIdeas, timingOf, tooSlow, type Angle, type Does, type Effort, type Reason, type Timing } from "../src/lib/ideas.ts";
import { add } from "./fill.ts";
import type { Db } from "./migrate.ts";

type NewIdea = {
  angle: Angle; saw: string; link?: string; name: string; says: string;
  /** Why it was left out, or the name of the idea it was joined with. */
  dropped?: { reason: Exclude<Reason, "too_slow">; note: string; free?: string }; merged?: { into: string; note: string };
  freeCheckedOn?: string; does?: Does; form?: string; alone?: boolean; aloneWhy?: string;
  /** The next known date and its source. "timing" is only for an example whose date is not recorded. */
  next?: { on: string; link: string }; timing?: Timing;
  example?: { item?: string; note: string; exact: boolean; points: number; count: number };
};
export type WayForward = {
  kind: "start_up" | "product" | "proposal"; field: "our_domain" | "open_field"; problem: string; who_pays: string; why_now: string; first_test: string; proves_it_wrong: string;
  ai_does: string[]; people_do: string[]; resources: object[]; similar_example: object; warning_case: object; role_uses: object;
};
export type NewIdeas = {
  sample: boolean; signals: { item: string; question: string; ideas: NewIdea[] }[]; /** By the idea's name. */ best: Record<string, WayForward>;
  /** Signals that leave the five on the page. Their ideas stay stored and still compete. */
  aside?: { item: string; why: string }[];
  /** A real example found since for an idea that is already stored, by the idea's name. */
  found?: Record<string, { note: string; exact: boolean; points: number; count: number; freeCheckedOn?: string }>;
  /** Why each best guess stays, moves or is new, by the idea's name. */
  standing?: Record<string, string>;
};

export async function addIdeas(db: Db, month: string, run: string, checked: string, { sample, signals, best, aside = [], found = {}, standing = {} }: NewIdeas): Promise<void> {
  const all = signals.flatMap((s) => s.ideas.map((idea) => {
    const effort: Effort | null = idea.alone === undefined ? null : idea.alone ? "under_a_week" : "several_weeks";
    const timing = idea.merged || idea.alone === undefined ? null : (idea.timing ?? timingOf(idea.next?.on ?? null, month));
    const late = !idea.dropped && !idea.merged && tooSlow(effort, timing);
    return { ...idea, item: s.item, effort, timing, late, outcome: idea.merged ? ("merged" as const) : idea.dropped || late ? ("dropped" as const) : ("kept" as const), example_points: idea.example?.points ?? null, example_count: idea.example?.count ?? 0 };
  }));
  // A month that already has ideas keeps them: new ones join at the end, and the best guesses are chosen again from all of them.
  const one = async (what: string, sql: string, values: unknown[]) => { if ((await db.query(`${sql} returning 1`, values)).rows.length !== 1) throw new Error(`Nothing is called ${what}`); };
  for (const { item, why } of aside) await one(item, "update tracker.idea_signal set place = null, set_aside = $3 where issue_id = $1 and item_id = $2", [month, item, why]);
  for (const [name, e] of Object.entries(found))
    await one(name, "update tracker.idea_path set example_note = $3, example_exact = $4, example_points = $5, example_count = $6, free_checked_on = coalesce($7, free_checked_on) where issue_id = $1 and name = $2", [month, name, e.note, e.exact, e.points, e.count, e.freeCheckedOn ?? null]);
  const before = (await db.query<{ id: number; name: string; item_id: string; outcome: "kept" | "dropped" | "merged"; effort: Effort | null; timing: Timing | null; example_points: number | null; example_count: number; rank: number | null }>(
    "select id, name, item_id, outcome, effort, timing, example_points, example_count, rank from tracker.idea_path where issue_id = $1 order by rank, id", [month])).rows;
  const taken = (await db.query<{ item_id: string; place: number | null }>("select item_id, place from tracker.idea_signal where issue_id = $1", [month])).rows;
  const free = [1, 2, 3, 4, 5].filter((n) => !taken.some((t) => t.place === n));
  if (signals.length > free.length) throw new Error("A page walks through five signals at most, so set some aside first");
  const best3 = rankIdeas<(typeof before)[number] | (typeof all)[number]>([...before, ...all]);
  const hidden = before.find((i) => best3.includes(i) && taken.some((t) => t.item_id === i.item_id && t.place === null));
  if (hidden) throw new Error(`${hidden.name} is a best guess, so its signal stays on the page`);
  if (before.length) {
    await db.query("update tracker.idea_path set rank = null, standing = null where issue_id = $1 and rank is not null", [month]);
    for (const [n, i] of best3.entries()) if ("id" in i) await db.query("update tracker.idea_path set rank = $2 where id = $1", [i.id, n + 1]);
  }
  for (const [n, s] of signals.entries()) await add(db, "idea_signal", { issue_id: month, item_id: s.item, run_id: run, place: free[n], question: s.question, sample }, "item_id");
  const ids = new Map<string, number>(before.map((i) => [i.name, i.id]));
  for (const i of all.sort((a, b) => Number(Boolean(a.merged)) - Number(Boolean(b.merged)) || ANGLES.indexOf(a.angle) - ANGLES.indexOf(b.angle))) {
    const into = i.merged && ids.get(i.merged.into);
    if (i.merged && !into) throw new Error(`Nothing is called ${i.merged.into}`);
    const place = best3.indexOf(i);
    ids.set(i.name, await add(db, "idea_path", {
      issue_id: month, item_id: i.item, angle: i.angle, saw: i.saw, saw_link: i.link ?? null, name: i.name, says: i.says, outcome: i.outcome,
      reason: i.late ? "too_slow" : (i.dropped?.reason ?? null), outcome_note: i.late ? "The news would be old before it is ready." : (i.dropped?.note ?? i.merged?.note ?? null), merged_into: into ?? null,
      free_checked_on: i.freeCheckedOn ?? null, free_link: i.dropped?.free ?? null, does: i.does ?? null, form: i.form ?? null, one_person: i.alone ?? null, one_person_reason: i.aloneWhy ?? null,
      next_date: i.next?.on ?? null, next_date_link: i.next?.link ?? null, timing: i.timing, example_item_id: i.example?.item ?? null, example_note: i.example?.note ?? null, example_exact: i.example?.exact ?? null,
      example_points: i.example_points, example_count: i.example_count, rank: place < 0 ? null : place + 1,
    }));
  }
  for (const [name, why] of Object.entries(standing)) await one(name, "update tracker.idea_path set standing = $3 where issue_id = $1 and name = $2 and rank is not null", [month, name, why]);
  const ready = new Set((await db.query<{ path_id: number }>("select path_id from tracker.idea where issue_id = $1 and path_id is not null and replaced_at is null", [month])).rows.map((i) => i.path_id));
  for (const i of best3) {
    if ("id" in i && ready.has(i.id)) continue;
    const way = best[i.name];
    if (!way) throw new Error(`${i.name} is a best guess, so it needs its way forward`);
    const { resources, ...rest } = way;
    const id = await add(db, "idea", { issue_id: month, run_id: run, title: i.name, claims_checked_at: checked, live_at: checked, path_id: ids.get(i.name), ...rest, resources: JSON.stringify(resources) });
    await add(db, "basis", { idea_id: id, item_id: "id" in i ? i.item_id : i.item });
  }
}
