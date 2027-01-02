// One theme's page: its records and the places on its two drawings. The browser uses this file too, so it never opens the database.
import type { Area } from "./radar.ts";

export type Point = { on: string; percent: number; low: number; high: number };
export type Fact = { id: string; finding: string; source_name: string; source_date: string; source_url: string | null; /** How far it moved the chance, in points. Background facts moved nothing. */ points: number | null; fresh: boolean; bearing: "direct" | "indirect" };
export type Reading = { read_on: string; label: string; period: string; value: number; sample: string; url: string; margin: number | null };
export type Measure = { id: number; title: string; who_is_measured: string; unit: string; weak_point: string; is_survey: boolean; line: number | null; source_name: string; readings: Reading[] };
export type Example = { id: number; kind: "company" | "competitor" | "free"; name: string; what: string; proof: number; source_name: string; source_date: string; source_url: string };
export type Check = { id: number; question: string; forecast: number; due_on: string; answer: "yes" | "no" | "void" | null; what_happened: string | null };
type Link = { name: string; url: string };
export type Side = "towards" | "against" | "background";
/** The short page's own words. Its facts explain the theme and never count as signals. */
export type Case = { why: string; impact: string; evidence: { side: Side; text: string; date: string; sources: Link[] }[]; today: string; today_date: string; today_sources: Link[]; prediction: string; decided_by: string };
export type ThemePage = {
  case: Case | null;
  id: string; name: string; short_name: string; meaning: string; joined_because: string; joined: string; area: Area; place: number;
  wording: string; plain: string; decided_by: string; deciding_reading: string; ends_on: string;
  independent: number; needed: number;
  /** Empty while it is too early to say, so the stored chance never leaves the server. */
  chances: Point[]; change: number | null;
  story: { why_it_matters: string; change_our_mind: string; use_level: string | null; use_words: string; use_sources: { name: string; url: string }[] | null } | null;
  for: Fact[]; against: Fact[]; /** About the theme, and not pointing either way. */ also: Fact[]; measures: Measure[]; examples: Example[]; checks: Check[];
  human: { name: string; step: string } | null; technical: { name: string; step: string } | null;
};

export const PROOF = ["an opinion", "a seller’s claim", "a survey, or its own estimate", "a measured result", "an independent study"];
export const KIND = { company: "Company", competitor: "Competitor", free: "Free to build on" } as const;
export const SIDE: Record<Side, string> = { towards: "Makes the prediction more likely", against: "Makes it less likely", background: "Background" };
/** What we say about a chance. Under 40% we do not expect it, so it is not called our prediction. */
export const heading = (percent: number | null) => (percent !== null && percent < 40 ? "What we are testing, not happened yet" : "Our prediction, not happened yet");
/** "a 70% chance" or "an 85% chance". */
export const aChance = (percent: number) => `${percent === 8 || percent === 11 || percent === 18 || (percent >= 80 && percent < 90) ? "an" : "a"} ${percent}% chance`;
export function chanceLine(percent: number): string {
  if (percent >= 60) return `We give this ${aChance(percent)}.`;
  return percent >= 40 ? `We give this ${aChance(percent)}, so it could go either way.` : `We give this only ${aChance(percent)}, so we do not expect it to happen.`;
}
/** The last day of a month given by its first. */
export const endOf = (month: string) => { const d = new Date(`${month}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1, 0); return d.toISOString().slice(0, 10); };

// The radar beside the title is 600 by 600.
export const radius = (percent: number) => Math.min(232, 250 - (percent - 10) * 2.7);
export const spot = (degrees: number, r: number) => { const a = ((degrees - 90) * Math.PI) / 180; return { x: +(300 + r * Math.cos(a)).toFixed(1), y: +(300 + r * Math.sin(a)).toFixed(1) }; };

/** The chart of chances. Time runs to the day the prediction is decided, and nothing is drawn between today and then but the way there. */
export function chart(points: Point[], ends: string, shape: { left: number; right: number; top: number; unit: number }) {
  const day = (d: string) => Date.parse(`${d}T00:00:00Z`);
  const first = day(points[0]!.on), last = day(ends);
  const x = (d: string) => shape.left + ((day(d) - first) / Math.max(1, last - first)) * (shape.right - shape.left);
  const y = (percent: number) => shape.top + (100 - percent) * shape.unit;
  return { dots: points.map((p) => ({ ...p, x: x(p.on), y: y(p.percent), high_y: y(p.high), low_y: y(p.low) })), end: { x: shape.right, y: y(points.at(-1)!.percent) }, y };
}

/** The number that a full bar stands for. Small shares are all drawn against 45, so bars on one page compare. Others leave a fifth of the room free. */
export const longest = (m: Measure) => { const top = Math.max(...m.readings.map((r) => r.value), m.line ?? 0); return m.unit === "%" && top <= 45 ? 45 : top * 1.2 || 1; };
export const shown = (value: number, unit: string) => (unit === "number" ? `${value}` : unit.startsWith("$") ? `$${value}${unit.slice(1)}` : `${value}${unit}`);

/** The average error of the answered questions: 0 is perfect, and always guessing 50% gives 0.25. */
export function record(checks: Check[]): { answered: number; error: number } | null {
  const done = checks.filter((c) => c.answer === "yes" || c.answer === "no");
  return done.length ? { answered: done.length, error: done.reduce((sum, c) => sum + (c.forecast - (c.answer === "yes" ? 1 : 0)) ** 2, 0) / done.length } : null;
}
