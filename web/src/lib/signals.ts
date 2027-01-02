// The Signals page: its records, their order, and where each dot goes. The browser uses this file too, so it never opens the database.
import { LEVELS, type Kind, type Level, type RatingRules } from "./rating.ts";
import type { Reader } from "./words.ts";

export type Proof = { text: string; publisher: string; date: string | null; url: string | null };
export type Signal = {
  id: string; name: string; title: string; fact: string; what: string; caution: string | null; reviewed: boolean; provisional: boolean;
  kind: Kind | null; type: string | null; themes: string[]; functions: string[]; industries: string[]; regions: string[];
  actions: Partial<Record<Reader, string>>; for: Proof[]; against: Proof[]; points: number | null;
  /** When it happened, such as "2026-12". */
  month: string;
  /** It happened this month. */
  fresh: boolean;
  /** An older signal that was judged again this month. */
  updated: boolean;
  rating: null | {
    reach: number; impact: number; effort: number; proof: number; confidence: number; rice: number; reach_reason: string; impact_reason: string; effort_reason: string;
    need_name: string; need_evidence: number; need_priority: number; need_score: number; level: Level; needs_proof: boolean; held_reason: string | null; override_reason: string | null;
  };
};
export type Judged = Signal & { kind: Kind; rating: NonNullable<Signal["rating"]> };
export type SignalPage = { month: string; signals: Signal[]; rules: RatingRules };

export const TYPES: Record<string, string> = {
  "Enterprise use": "What a real company did with AI, and what happened.", "Competitor move": "What a consulting firm, or a rival of Salesforce, launched or changed.",
  "New capability": "Something the technology can do now that it could not before.", "Open source": "Free software you can use and build on, within its licence.",
  "Market data": "A survey or statistic about many companies.", "Law and rules": "A new law or official rule, or a change to one.",
  "Skills and jobs": "What employers ask for, or how jobs are changing.", Security: "An attack, a weak point, or a warning about one.",
};
export const FUNCTIONS: Record<string, string> = {
  "Customer service": "Helping customers and answering their questions.", "Software and IT": "Building and running computer systems.",
  Finance: "Accounts, payments and planning money.", "Whole business": "Affects most parts of a company.",
};

export const isJudged = (s: Signal): s is Judged => s.rating !== null && s.kind !== null;
/** Most important first: the level, then the RICE score, then the need. */
export const byImportance = (a: Judged, b: Judged) =>
  LEVELS.indexOf(a.rating.level) - LEVELS.indexOf(b.rating.level) || b.rating.rice - a.rating.rice || b.rating.need_score - a.rating.need_score || a.name.localeCompare(b.name);

/** Gold, Critical risk and Act now share the top level but never a colour. */
export type Tone = "gold" | "critical" | "act_now" | Exclude<Level, "act_now">;
export const toneOf = (s: Judged): Tone => (s.rating.level !== "act_now" ? s.rating.level : s.kind === "opportunity" ? "gold" : s.kind === "risk" && s.rating.impact >= 3 ? "critical" : "act_now");

// The chart. RICE goes right on a scale where each doubling is the same step, so small scores stay readable. Need goes up from 5.
export type Shape = { width: number; height: number; box: { left: number; top: number; right: number; bottom: number }; step: number; top: number; unit: number; six: number; size: number; /** Each line sits this far below its value, so a dot exactly on the line is clearly inside. */ room: number };
export const WIDE: Shape = { width: 850, height: 500, box: { left: 34, top: 4, right: 844, bottom: 466 }, six: 544, step: 81.2, top: 34, unit: 80.4, size: 27, room: 15 };
export const NARROW: Shape = { width: 350, height: 330, box: { left: 26, top: 4, right: 348, bottom: 298 }, six: 223.7, step: 28.4, top: 34, unit: 46.8, size: 25, room: 14 };

export const chartX = (rice: number, c: Shape) => Math.max(c.box.left + c.room, Math.min(c.box.right - c.room, c.six + c.step * Math.log2(Math.max(rice, 0.01) / 6)));
export const chartY = (need: number, c: Shape) => Math.min(c.box.bottom - c.room, c.top + (10 - need) * c.unit);
export const chartLines = (rules: RatingRules, c: Shape) => ({
  look: chartX(rules.lines.look_closer.rice, c) - c.room, watch: chartX(rules.lines.watch.rice, c) - c.room, act: chartY(rules.lines.act_now.need, c) + c.room,
});

export type Dot = { id: string; x: number; y: number; side: "right" | "left" | "above" | "below" | null; /** How far a name above or below its dot stands to one side, or one beside it stands lower. */ shift: number; /** How much further off it stands. */ off: number; /** How wide a name on two lines is, when one line would cover something. */ fold: number };
type Box = { left: number; right: number; top: number; bottom: number };
const hits = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Only this many dots carry their name, the most important first. The others show theirs when chosen or pointed at. */
const NAMED = 6;
/** Where the chart's own words are, so nothing covers them. */
const labels = (c: Shape, watch: number): Box[] => {
  const { left, right, top, bottom } = c.box, wide = c === WIDE, low = bottom - (wide ? 38 : 32);
  return [{ left: left + 10, right: left + 122, top: low, bottom }, { left: right - 122, right, top: low, bottom }, { left: right - (wide ? 160 : 90), right, top, bottom: top + (wide ? 54 : 30) },
    { left: watch + 4, right: watch + (wide ? 76 : 70), top: bottom - (wide ? 38 : 60), bottom: bottom - (wide ? 0 : 34) }];
};
/** Where the low-priority signals stand together as one number: the middle of their own zone, at their average need. */
export function placeGroup(signals: Judged[], rules: RatingRules, c: Shape) {
  const y = signals.reduce((sum, s) => sum + chartY(s.rating.need_score, c), 0) / (signals.length || 1);
  return { x: (c.box.left + chartLines(rules, c).watch) / 2, y: Math.max(c.box.top + 30, Math.min(c.box.bottom - 64, y)) };
}

/** Puts every dot at its score. Two dots at one score step aside just enough to be seen, and never across a line. */
export function placeDots(signals: Judged[], rules: RatingRules, c: Shape, group?: { x: number; y: number }, chosen?: string): Dot[] {
  const lines = chartLines(rules, c), words = labels(c, lines.watch), kept = [...words];
  const round = c === NARROW ? 20 : 24;
  if (group) kept.push({ left: group.x - round, right: group.x + round, top: group.y - round, bottom: group.y + round });
  const half = c.size / 2, clear = c === WIDE ? half : 10; // as much of a dot as can be seen
  // A dot belongs where its score puts it, with the whole of it on that side of the line
  const area = (s: Judged) => {
    const { rice, need_score: need } = s.rating, { look_closer, watch, act_now } = rules.lines;
    const right = rice >= look_closer.rice, middle = !right && rice >= watch.rice;
    return {
      left: right ? lines.look + clear : middle ? lines.watch + clear : c.box.left + half, right: right ? c.box.right - half : (middle ? lines.look : lines.watch) - clear,
      top: right && need < act_now.need ? lines.act + clear : c.box.top + half, bottom: right && need >= act_now.need ? lines.act - clear : c.box.bottom - half,
    };
  };
  const dots: Dot[] = [];
  for (const s of signals) {
    const own = area(s), x = Math.max(own.left, Math.min(own.right, chartX(s.rating.rice, c))), y = Math.max(own.top, Math.min(own.bottom, chartY(s.rating.need_score, c)));
    const free = (px: number, py: number) => px >= own.left && px <= own.right && py >= own.top && py <= own.bottom && !kept.some((k) => hits(k, { left: px - half, right: px + half, top: py - half, bottom: py + half })) && dots.every((d) => Math.hypot(d.x - px, d.y - py) >= c.size);
    let spot = { x, y };
    search: for (let ring = 0; ring < 20; ring++) for (let turn = 0; turn < (ring ? 8 * ring : 1); turn++) {
      const angle = (turn / (8 * ring || 1)) * 2 * Math.PI;
      const next = { x: x + ring * (c.size / 2) * Math.cos(angle), y: y + ring * (c.size / 2) * Math.sin(angle) };
      if (free(next.x, next.y)) { spot = next; break search; }
    }
    dots.push({ id: s.id, ...spot, side: null, shift: 0, off: 0, fold: 0 });
  }
  // Names go where nothing else is. One that fits nowhere is shown when its dot is chosen or pointed at.
  const taken: Box[] = [...kept, ...dots.map((d) => ({ left: d.x - clear, right: d.x + clear, top: d.y - clear, bottom: d.y + clear }))];
  const crosses = (b: Box) => [lines.look, lines.watch].some((x) => b.left < x && b.right > x) || (b.right > lines.look && b.top < lines.act && b.bottom > lines.act);
  const named = dots.map((d, n) => ({ d, s: signals[n]!, on: d.id === chosen })).filter(({ on }, n) => on || n < NAMED).sort((a, b) => Number(b.on) - Number(a.on));
  for (const { d, s, on } of named) {
    // The chosen dot has a ring round it, so its name stands further off. It always shows, so it takes the place that covers least.
    const far = half + (on ? 7 : 1), letter = c === NARROW ? 6.7 : s.rating.level === "act_now" ? 8.8 : 7.4;
    const covers = (box: Box) => taken.reduce((sum, t) => sum + (hits(t, box) ? (words.includes(t) ? 0.4 : 1) : 0), 0) + (crosses(box) ? 0.5 : 0);
    const look = (wide: number, tall: number) => {
      const sides: [Dot["side"], Box, number, number][] = [];
      // Beside its dot, a chosen name may stand a little higher or lower
      for (const up of on ? [0, -6, 6, -12, 12] : [0]) {
        const beside = { top: d.y + up - tall / 2, bottom: d.y + up + tall / 2 };
        sides.push(["right", { left: d.x + far, right: d.x + far + wide, ...beside }, up, 0], ["left", { left: d.x - far - wide, right: d.x - far, ...beside }, up, 0]);
      }
      // Above or below, a name may slide sideways as long as it still touches its dot
      for (const off of on ? [0, 14, 28, 42, 56] : [0]) for (let slide = 0; slide <= wide / 2 - 8; slide += 6) for (const shift of slide ? [-slide, slide] : [0]) {
        const left = d.x + shift - wide / 2, right = left + wide;
        sides.push(["above", { left, right, top: d.y - far - off - tall, bottom: d.y - far - off }, shift, off], ["below", { left, right, top: d.y + far + off, bottom: d.y + far + off + tall }, shift, off]);
      }
      const inside = sides.filter(([, box]) => box.left > c.box.left && box.right < c.box.right && box.top > c.box.top && box.bottom < c.box.bottom);
      return on ? inside.sort((a, b) => covers(a[1]) - covers(b[1]))[0] : inside.find(([, box]) => !covers(box));
    };
    let best = look(s.name.length * letter + 16, 24);
    if (on && c === NARROW && s.name.includes(" ") && (!best || covers(best[1]) >= 1)) {
      const cut = s.name.split(" "), lines = cut.slice(1).map((_, n) => Math.max(cut.slice(0, n + 1).join(" ").length, cut.slice(n + 1).join(" ").length));
      const fold = Math.ceil(Math.min(...lines) * letter + 20), folded = look(fold, 40);
      if (folded && (!best || covers(folded[1]) < covers(best[1]))) { best = folded; d.fold = fold; }
    }
    if (best) { d.side = best[0]; d.shift = best[2]; d.off = best[3]; taken.push(best[1]); }
  }
  return dots;
}

/** What a visitor can narrow the list by. Each one is kept in the page's address under this name. */
export const FILTERS = { role: "", kind: "", theme: "", month: "", type: "", function: "", industry: "", region: "" };
export type Filter = typeof FILTERS;
export type View = { filter: Filter; all: boolean; signal: string };
/** Without a word on it, the page shows the newest month. Anything asked for by name is looked for in every month. */
export const allByDefault = (signals: Signal[], filter: Filter, signal: string) => Boolean(signal) || Object.values(filter).some(Boolean) || !signals.some((s) => s.fresh || s.updated);

/** Reads the address. A value the page does not know is ignored, so an old or mistyped link still opens. */
export function readView(asked: Record<string, string | string[] | undefined>, signals: Signal[], themes: string[]): View {
  const known: Record<keyof Filter, string[]> = {
    role: ["consultant", "engineer", "student"], kind: ["opportunity", "risk", "rule"], theme: themes, month: signals.map((s) => s.month), type: Object.keys(TYPES),
    function: signals.flatMap((s) => s.functions), industry: signals.flatMap((s) => s.industries), region: signals.flatMap((s) => s.regions),
  };
  const one = (name: string, values: string[]) => { const v = asked[name]; return typeof v === "string" && values.includes(v) ? v : ""; };
  const filter = Object.fromEntries(Object.entries(known).map(([name, values]) => [name, one(name, values)])) as Filter;
  const signal = one("signal", signals.map((s) => s.id)), view = one("view", ["all", "month"]);
  return { filter, signal, all: view ? view === "all" : allByDefault(signals, filter, signal) };
}
