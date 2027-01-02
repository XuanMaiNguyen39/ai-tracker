// What the Radar page reads. The older pages have theirs in read.ts.
import { read } from "./database.ts";
import { makeStops, type Area, type Milestone, type Move, type Radar, type RadarSignal, type Takeaway, type Theme } from "./radar.ts";

export async function getRadar(): Promise<Radar | null> {
  return read(async (query) => {
    const rows = async <T>(sql: string, values?: unknown[]) => (await query<{ row: T }>(`select to_jsonb(v) as row from (${sql}) v`, values)).map((r) => r.row);
    const [issue] = await rows<{ month: string }>("select month from pilot.issues order by month desc limit 1");
    const themes = await rows<Omit<Theme, "outlooks">>("select * from pilot.themes where state <> 'retired' and claim_id is not null and place is not null order by area_id, place");
    if (!issue || !themes.length) return null;
    const outlooks = await rows<any>("select o.* from pilot.outlooks o join pilot.themes t on t.claim_id = o.claim_id order by o.issue_id");
    const milestones = await rows<Milestone>("select m.* from pilot.milestones m join pilot.themes t on t.id = m.theme_id where t.state <> 'retired' order by m.month, m.rank, m.id");
    const updates = new Set<string>(outlooks.map((o) => o.issue_id));
    const stops = makeStops(milestones, updates, issue.month);
    // A month where nothing stood out takes the name of its newest rated signal, or its newest listed one.
    const bare = stops.filter((s) => !s.coming && !s.milestones.length);
    const named = bare.length ? await rows<{ month: string; name: string; what: string }>("select distinct on (month) month, short_name as name, title as what from pilot.items where month = any($1) order by month, rating is null, event_date desc, id desc", [bare.map((s) => s.month)]) : [];
    for (const s of bare) s.signal = named.find((n) => n.month === s.month);
    const items = await rows<{ id: string; month: string; short_name: string }>("select id, month, short_name from pilot.items where status <> 'archived'");
    for (const s of stops) if (!s.coming) {
      s.signals = items.filter((i) => i.month === s.month).length;
      // An event recorded under a signal's own name is that signal.
      for (const m of s.milestones) m.item_id = items.find((i) => i.id === m.item_id || (!m.item_id && i.month === s.month && `${i.short_name} `.startsWith(`${m.name} `)))?.id ?? null;
    }
    return {
      month: issue.month, stops, today: stops.findIndex((s) => s.month === issue.month && !s.coming), needed: 5,
      areas: await rows<Area>("select * from pilot.areas order by sort_order"),
      themes: themes.map((t) => ({ ...t, outlooks: outlooks.filter((o) => o.theme_id === t.id).map((o) => ({
        month: o.issue_id, percent: Math.round(o.after * 100), before: Math.round(o.before * 100), low: Math.round(o.low * 100), high: Math.round(o.high * 100), independent: o.independent, enough: o.enough,
      })) })),
      takeaways: await rows<Takeaway>("select * from pilot.takeaways where issue_id = $1 order by reader", [issue.month]),
      moves: await rows<Move>("select * from pilot.market_moves order by side desc, rank, id"),
      signals: await rows<RadarSignal>(// In the first month, evidence counts as already known: it is shown, and moves nothing.
        "select * from pilot.signals where (issue_id = $1 or issue_id is null and date_trunc('month', published) = $1::date) and removed_in is null order by proof desc, published desc, id limit 8", [issue.month]),
    };
  });
}
