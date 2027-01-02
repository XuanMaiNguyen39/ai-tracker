// What the Signals page reads.
import { read } from "./database.ts";
import type { Area, Theme } from "./radar.ts";
import type { RatingRules } from "./rating.ts";
import type { Signal, SignalPage } from "./signals.ts";
import { figureText, plain, type Figures } from "./words.ts";

const REGIONS: Record<string, string> = { global: "Global", nz: "New Zealand", au: "Australia", us: "US", uk: "UK", eu: "EU" };

export async function getSignals(): Promise<SignalPage & { sample: boolean; areas: Area[]; themes: Omit<Theme, "outlooks">[]; chances: Record<string, { percent: number; enough: boolean; independent: number }> } | null> {
  return read(async (query) => {
    const rows = async <T = any>(sql: string, values?: unknown[]) => (await query<{ row: T }>(`select to_jsonb(v) as row from (${sql}) v`, values)).map((r) => r.row);
    const [issue] = await rows<{ month: string }>("select month from pilot.issues order by month desc limit 1");
    const month = issue?.month ?? `${new Date().toISOString().slice(0, 7)}-01`;
    const [stored] = await rows<{ rules: RatingRules; approved_on: string | null }>("select rules, approved_on from pilot.rating_versions order by added_on desc, id desc limit 1");
    if (!stored) return null;
    const items = await rows("select * from pilot.items where status <> 'archived' order by event_date desc, id");
    const evidence = await rows("select * from pilot.evidence order by published desc, id");
    const figures: Figures = Object.fromEntries(evidence.filter((e) => e.figure).map((e) => [e.id, { text: figureText(e.figure, e.unit), url: e.url, source: e.publisher }]));
    for (const r of await rows("select id, figure, unit, url, firm from pilot.report_findings where figure is not null")) figures[r.id] = { text: figureText(r.figure, r.unit), url: r.url, source: r.firm };
    const say = (words: string | null | undefined) => (words ? plain(words, figures) : "");

    const signals = items.map((i): Signal => {
      const mine = evidence.filter((e) => e.item_id === i.id);
      const proof = (e: any) => ({ text: `${e.figure ? `${figureText(e.figure, e.unit)} ` : ""}${say(e.finding)}`, publisher: e.publisher, date: e.published, url: e.url });
      const backs = mine.filter((e) => e.direction === "supports").map(proof);
      const r = i.rating;
      const fresh = i.month === month;
      return {
        id: i.id, name: i.short_name, title: i.title, fact: say(i.texts?.finding ?? i.whats_new), what: say(i.texts?.what_happened ?? i.whats_new), caution: i.caution ? say(i.caution_reason) : null,
        reviewed: i.review_state !== "not_yet_reviewed", provisional: i.status === "provisional", kind: i.kind, type: i.signal_type, themes: i.themes ?? [], functions: i.functions, industries: i.industries,
        regions: i.regions.map((x: string) => REGIONS[x] ?? x), points: i.points,
        actions: Object.fromEntries((["consultant", "engineer", "student"] as const).flatMap((role) => { const words = i.texts?.[`action_${role}`] ?? (i.action_reader === role ? i.action : null); return words ? [[role, say(words)]] : []; })),
        for: backs.length ? backs : (i.sources ?? []).map((s: any) => ({ text: "Where we found it", publisher: s.publisher, date: null, url: s.url })),
        against: mine.filter((e) => e.direction === "contradicts").map(proof),
        month: i.month.slice(0, 7), fresh, updated: !fresh && r?.month === month && i.first_seen < month,
        rating: r?.final_level ? { ...r, level: r.final_level } : null,
      };
    });
    const outlooks = await rows("select distinct on (theme_id) theme_id, after, enough, independent from pilot.outlooks order by theme_id, issue_id desc");
    return {
      month, signals, rules: stored.rules, sample: !stored.approved_on,
      areas: await rows<Area>("select * from pilot.areas order by sort_order"),
      themes: await rows("select * from pilot.themes where state <> 'retired' and place is not null order by area_id, place"),
      chances: Object.fromEntries(outlooks.map((o) => [o.theme_id, { percent: Math.round(o.after * 100), enough: o.enough, independent: o.independent }])),
    };
  });
}
