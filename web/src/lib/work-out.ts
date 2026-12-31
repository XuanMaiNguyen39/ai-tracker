// Reads one month's signals and works out each theme's chance. The monthly run and the owner's desk both use this, so there is one sum.
// "from" says where the rows are read: tracker for the monthly run, desk for the owner's desk, which may read only what the sum needs.
import { outlook, type Rules, type Signal } from "./outlook.ts";

type Row = Record<string, any>;
export type Ask = (sql: string, values?: unknown[]) => Promise<Row[]>;
export type Result = { claim: string; version: string; step: { before: number; after: number; low: number; high: number; independent: number; enough: boolean; working: Row; effects: { origin: string; signal: string | null; why: string; factor: number; applied: number }[] } };

export async function workOut(rows: Ask, from: "tracker" | "desk", month: string, only?: string[]): Promise<Result[]> {
  const newest = (await rows(`select id, rules from ${from}.outlook_version order by added_on desc, id desc limit 1`))[0];
  if (!newest) throw new Error("No version of the weights is stored");
  const claims = await rows(`select id, starting_outlook as start from ${from}.claim where published_at is not null and replaced_at is null and answer is null and starts_on <= $1::date order by id`, [month]);
  const results: Result[] = [];
  for (const { id, start } of claims.filter((c) => !only || only.includes(c.id))) {
    const months = await rows(
      `select i.month::text as month, v.id as version, v.rules from ${from}.issue i join ${from}.claim c on c.id = $1
       left join ${from}.outlook o on o.claim_id = c.id and o.issue_id = i.month and i.month < $2::date left join ${from}.outlook_version v on v.id = o.version
       where i.month between c.starts_on and $2::date order by i.month`, [id, month]);
    const missing = months.slice(0, -1).find((m) => !m.rules);
    if (missing) throw new Error(`${id} has no outlook for ${missing.month}, so ${month} cannot be worked out`);
    const all = await rows(
      `select g.id::text as id, g.origin_id::text as origin, g.direction, g.bearing, g.vendor, e.proof, g.issue_id::text as month, g.removed_in::text as removed
       from ${from}.signal g join ${from}.evidence e on e.id = g.evidence_id and e.revision = g.evidence_revision
       where g.claim_id = $1 and (g.issue_id is null or g.issue_id <= $2::date) order by g.id`, [id, month]);
    const counted = new Set((await rows(`select origin_id::text as origin from ${from}.counted_origin where claim_id = $1`, [id])).map((c) => c.origin));
    for (const s of all) if (s.month && counted.has(s.origin) && !all.some((b) => !b.month && b.origin === s.origin)) {
      throw new Error(`Signal ${s.id} comes from an origin that was only counted by hand. Record its earlier evidence first`);
    }
    const rules = newest.rules as Rules;
    const step = outlook(start, months.map((m) => ({
      rules: (m.rules ?? rules) as Rules,
      signals: all.filter((s) => s.month === m.month && s.removed !== m.month) as unknown as Signal[],
      removed: all.filter((s) => s.removed === m.month && s.month !== m.month).map((s) => s.id),
    })), id, all.filter((s) => !s.month) as unknown as Signal[]).at(-1)!;
    const independent = step.independent + [...counted].filter((origin) => !all.some((s) => s.origin === origin)).length;
    results.push({ claim: id, version: newest.id, step: { before: step.before, after: step.after, low: step.low, high: step.high, independent, enough: independent >= rules.enough, working: { limits: step.hit, undecided: step.undecided }, effects: step.effects } });
  }
  return results;
}
