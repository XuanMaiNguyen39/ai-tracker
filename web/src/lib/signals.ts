// The Signals page: its records, their order, and where each dot goes. The browser uses this file too, so it never opens the database.
import { LEVELS, type Kind, type Level, type RatingRules } from "./rating.ts";
import type { Reader } from "./words.ts";

export type Proof = { text: string; publisher: string; date: string | null; url: string | null };
export type Signal = {
  id: string; name: string; title: string; fact: string; what: string; caution: string | null; reviewed: boolean; provisional: boolean;
  kind: Kind | null; type: string | null; themes: string[]; functions: string[]; industries: string[]; regions: string[];
  actions: Partial<Record<Reader, string>>; for: Proof[]; against: Proof[]; points: number | null;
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

export type Dot = { id: string; x: number; y: number; side: "right" | "left" | "above" | "below" | null };
type Box = { left: number; right: number; top: number; bottom: number };
const hits = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Puts every dot at its score. Two dots at one score step aside just enough to be seen, and never across a line. */
export function placeDots(signals: Judged[], rules: RatingRules, c: Shape, named = true): Dot[] {
  const lines = chartLines(rules, c);
  const zone = (x: number, y: number) => `${x > lines.look ? 2 : x > lines.watch ? 1 : 0}${y < lines.act ? "up" : "down"}`;
  const half = c.size / 2;
  const dots: Dot[] = [];
  for (const s of signals) {
    const x = chartX(s.rating.rice, c), y = chartY(s.rating.need_score, c);
    const free = (px: number, py: number) => px >= c.box.left + half && px <= c.box.right - half && py >= c.box.top + half && py <= c.box.bottom - half && zone(px, py) === zone(x, y) && dots.every((d) => Math.hypot(d.x - px, d.y - py) >= c.size);
    let spot = { x, y };
    search: for (let ring = 0; ring < 12; ring++) for (let turn = 0; turn < (ring ? 8 * ring : 1); turn++) {
      const angle = (turn / (8 * ring || 1)) * 2 * Math.PI;
      const next = { x: x + ring * (c.size / 2) * Math.cos(angle), y: y + ring * (c.size / 2) * Math.sin(angle) };
      if (free(next.x, next.y)) { spot = next; break search; }
    }
    dots.push({ id: s.id, ...spot, side: null });
  }
  if (!named) return dots;
  // Names go where nothing else is. One that fits nowhere is shown when its dot is chosen or pointed at.
  const taken: Box[] = dots.map((d) => ({ left: d.x - half, right: d.x + half, top: d.y - half, bottom: d.y + half }));
  taken.push({ left: c.box.right - 160, right: c.box.right, top: c.box.top, bottom: c.box.top + 54 }, { left: c.box.left, right: c.box.right, top: c.box.bottom - 40, bottom: c.box.bottom });
  for (const [n, d] of dots.entries()) {
    const wide = signals[n]!.name.length * (signals[n]!.rating.level === "act_now" ? 8.8 : 7.4) + 16;
    const sides: [Dot["side"], Box][] = [
      ["right", { left: d.x + half + 1, right: d.x + half + wide, top: d.y - 12, bottom: d.y + 12 }], ["left", { left: d.x - half - wide, right: d.x - half - 1, top: d.y - 12, bottom: d.y + 12 }],
      ["above", { left: d.x - wide / 2, right: d.x + wide / 2, top: d.y - half - 24, bottom: d.y - half - 1 }], ["below", { left: d.x - wide / 2, right: d.x + wide / 2, top: d.y + half + 1, bottom: d.y + half + 24 }],
    ];
    const fits = sides.find(([, box]) => box.left > c.box.left && box.right < c.box.right && box.top > c.box.top && box.bottom < c.box.bottom && !taken.some((t) => hits(t, box)));
    if (fits) { d.side = fits[0]; taken.push(fits[1]); }
  }
  return dots;
}
