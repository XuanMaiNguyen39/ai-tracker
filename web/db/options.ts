// Stores the ideas a visitor chooses from, each with its pitch brief once that is researched. Running it again with a fuller file fills in the briefs.
import { DOES, type Brief, type Effort, type Timing } from "../src/lib/ideas.ts";
import { add } from "./fill.ts";
import type { Db } from "./migrate.ts";

export type OptionFile = {
  ideas: {
    name: string; signal: string; says: string; good_to_know: string | null; tag: "We recommend" | "Customer transformation" | null; effort: Effort; timing: Timing; effort_and_timing_are: string;
    shape: string | null; value_score: number | null; brief: Brief | null;
  }[];
};
type Path = { id: number; item_id: string; name: string; says: string; does: keyof typeof DOES | null; form: string | null; effort: Effort | null; timing: Timing | null; points: number | null };
const TAGS = { "We recommend": "recommended", "Customer transformation": "customer" } as const;
/** An idea of this kind never names a consulting firm. */
const FIRMS = /\b(PwC|PricewaterhouseCoopers|McKinsey|Bain|BCG|Boston Consulting|Deloitte|KPMG|EY|Ernst & Young|Accenture|Gartner)\b/;

const SHAPE: Record<keyof Brief, "text" | "maybe link" | string[]> = {
  pitch: "text", figures: ["figure", "meaning"], results: ["who", "what", "told_by", "link"], not_proven: "text", not_proven_link: "maybe link", how: [], areas: ["name", "what"], tools: ["name", "what", "link"], search_words: [], start_here: "text", discuss: [],
};
/** Says what is missing from a brief, or nothing when it is whole. */
function missing(brief: Brief): string[] {
  const text = (v: unknown) => typeof v === "string" && v.trim() !== "", link = (v: unknown) => text(v) && /^https:\/\/\S+$/.test(v as string);
  const wrong = Object.keys(brief).filter((k) => !(k in SHAPE));
  for (const [key, shape] of Object.entries(SHAPE) as [keyof Brief, (typeof SHAPE)[keyof Brief]][]) {
    const v: unknown = brief[key];
    const good = shape === "text" ? text(v) : shape === "maybe link" ? v === null || link(v)
      : Array.isArray(v) && v.length > 0 && v.every((x) => (shape.length ? shape.every((f) => (f === "link" ? link(x[f]) : text(x[f]))) : text(x)));
    if (!good) wrong.push(key);
  }
  return wrong;
}

export async function addOptions(db: Db, month: string, { ideas }: OptionFile): Promise<{ ideas: number; briefs: number }> {
  const { rows: signals } = await db.query<{ id: string; name: string }>("select s.item_id as id, i.short_name as name from pilot.idea_signals s join pilot.items i on i.id = s.item_id where s.issue_id = $1 and s.place is not null", [month]);
  const { rows: paths } = await db.query<Path>("select id, item_id, name, says, does, form, effort, timing, nullif(example_points, 0) as points from pilot.idea_paths where issue_id = $1", [month]);
  const { rows: before } = await db.query<{ name: string }>("select name from tracker.idea_option where issue_id = $1", [month]);
  // A consulting firm that only the owner reads is never quoted or linked here, whoever wrote the brief.
  const { rows: owned } = await db.query<{ publisher: string; url: string }>("select publisher, url from tracker.source where lane = 'person_only' and publisher_view = 'consultant'");
  const stop = (why: string): never => { throw new Error(why); };
  for (const { name } of before) if (!ideas.some((i) => i.name === name)) stop(`${name} is on the page but not in the file`);
  for (const s of signals) if (!ideas.some((i) => i.signal === s.name)) stop(`${s.name} has no ideas in the file`);
  const placed = new Map<string, number>();
  for (const i of ideas) {
    const signal = signals.find((s) => s.name === i.signal) ?? stop(`${i.name} belongs to ${i.signal}, which is not on the page`);
    const tag = i.tag === null ? null : (TAGS[i.tag] ?? stop(`${i.name} has an unknown tag`));
    const path = paths.find((p) => p.item_id === signal.id && p.name === i.name);
    if (!path && tag !== "customer") stop(`${i.name} is not one of the month's ideas`);
    if (path) {
      // The stored record is the one that was checked, so the file may add to it and never differ from it.
      const shape = path.does && path.form ? `${DOES[path.does].name}, as a ${path.form}` : null;
      for (const [what, file, stored] of [["wording", i.says, path.says], ["shape", i.shape, shape], ["value score", i.value_score, path.points], ["effort", i.effort, path.effort ?? i.effort], ["timing", i.timing, path.timing ?? i.timing]])
        if (file !== stored) stop(`${i.name}: the ${what} in the file is not the stored one`);
    } else if (i.shape !== null || i.value_score !== null) stop(`${i.name} has a shape or a score that is not stored`);
    if (tag === "customer" && FIRMS.test(JSON.stringify(i))) stop(`${i.name} names a consulting firm`);
    const wrong = i.brief ? missing(i.brief) : [];
    if (wrong.length) stop(`The brief of ${i.name} is not whole: ${wrong.join(", ")}`);
    for (const [, host] of JSON.stringify(i.brief).matchAll(/https:\/\/([^/"]+)/g)) {
      const firm = owned.find((o) => `.${host}`.endsWith(`.${new URL(o.url).host.replace(/^www\./, "")}`));
      if (firm) stop(`The brief of ${i.name} uses ${firm.publisher}, which only the owner reads`);
    }
    const place = (placed.get(signal.id) ?? 0) + 1;
    placed.set(signal.id, place);
    const row = { item_id: signal.id, place, says: i.says, good_to_know: i.good_to_know, tag, effort: i.effort, timing: i.timing, estimated: !path?.effort || !path.timing, path_id: path?.id ?? null, brief: i.brief };
    if (before.some((b) => b.name === i.name)) {
      const names = Object.keys(row);
      await db.query(`update tracker.idea_option set ${names.map((n, at) => `${n} = $${at + 3}`).join(", ")} where issue_id = $1 and name = $2`, [month, i.name, ...Object.values({ ...row, brief: i.brief && JSON.stringify(i.brief) })]);
    } else await add(db, "idea_option", { issue_id: month, name: i.name, ...row });
  }
  return { ideas: ideas.length, briefs: ideas.filter((i) => i.brief).length };
}
