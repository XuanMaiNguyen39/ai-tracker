// The Radar page: its records, its timeline and where each dot goes. The browser uses this file too, so it never opens the database.
import { ring, type Ring } from "./outlook.ts";
import type { Reader } from "./words.ts";

export type Area = { id: "people" | "business" | "technology"; sort_order: number; name: string; question: string };
export type Outlook = { month: string; percent: number; low: number; high: number; before: number; independent: number; enough: boolean };
export type Theme = {
  id: string; area_id: Area["id"]; place: number; name: string; short_name: string; meaning: string; reader_question: string; joined_because: string;
  wording: string; in_plain_words: string; decided_by: string; starts_on: string;
  /** Oldest first. */
  outlooks: Outlook[];
};
export type Milestone = { id: number; theme_id: string; month: string; date_words: string | null; name: string; state: "happened" | "coming" | "missed"; question: string | null; what: string; rank: number; /** The company behind it, when its mark can be shown. */ maker: string | null; /** The signal that reports it. */ item_id: string | null };
export type Stop = { key: string; month: string; words: string | null; coming: boolean; milestones: Milestone[]; /** An outlook was worked out for this month. */ update: boolean; /** A month without a milestone is named by a signal instead. */ signal?: { name: string; what: string }; /** How many signals the Signals page has for this month. */ signals: number };
export type Move = { id: number; side: "services" | "crm"; company: string; what: string; why: string; publisher: string; date_words: string; url: string };
export type Takeaway = { reader: Reader; sentence: string; action: string; figure: string; figure_meaning: string; source_line: string; theme_id: string };
export type Radar = { areas: Area[]; themes: Theme[]; stops: Stop[]; today: number; takeaways: Takeaway[]; moves: Move[]; signals: RadarSignal[]; month: string; needed: number };
export type RadarSignal = { id: number; theme_id: string; direction: "supports" | "contradicts" | "neither"; finding: string; publisher: string; url: string | null; published: string };

/** One stop for each month with something to show: the last twelve, then the dated events ahead. */
export function makeStops(milestones: Milestone[], updates: Set<string>, now: string): Stop[] {
  const first = new Date(`${now}T00:00:00Z`);
  first.setUTCMonth(first.getUTCMonth() - 11);
  const from = first.toISOString().slice(0, 10);
  const stops = new Map<string, Stop>();
  const stop = (month: string, words: string | null, coming: boolean) => {
    const key = `${month}${words ?? ""}${coming ? "+" : ""}`;
    if (!stops.has(key)) stops.set(key, { key, month, words, coming, milestones: [], update: !coming && updates.has(month), signals: 0 });
    return stops.get(key)!;
  };
  for (const month of [...updates, now]) if (month >= from && month <= now) stop(month, null, false);
  for (const m of milestones) if (m.state === "coming" || (m.month >= from && m.month <= now)) stop(m.month, m.date_words, m.state === "coming").milestones.push(m);
  return [...stops.values()].sort((a, b) => Number(a.coming) - Number(b.coming) || a.month.localeCompare(b.month));
}

/** The outlook a theme had at a stop. Before its first one, and for the months ahead, the dot stays where it is known to be. */
export const outlookAt = (theme: Theme, month: string): Outlook | undefined => theme.outlooks.filter((o) => o.month <= month).at(-1) ?? theme.outlooks[0];

// The drawing is 800 by 400, with the radar in the middle and the names at the sides.
export const CENTRE = { x: 400, y: 200 };
export const EDGE = 166;
/** Distance from the centre shows the chance and nothing else. The numbers are the approved design's. A very low chance stays inside the edge. */
export const distance = (percent: number) => Math.min(24 + ((90 - percent) / 80) * 142, EDGE - 6);
export const RINGS: { name: Ring; edge: number }[] = [{ name: "Likely", edge: 77 }, { name: "Uncertain", edge: 113 }, { name: "Unlikely", edge: EDGE }];

/** Degrees clockwise from the top. Each area holds a third of the circle and five fixed places. */
export const angle = (area: number, place: number) => (area - 1) * 120 + (place - 1) * 24 + 12;
export function point(degrees: number, radius: number) {
  const turn = ((degrees - 90) * Math.PI) / 180;
  return { x: CENTRE.x + radius * Math.cos(turn), y: CENTRE.y + radius * Math.sin(turn) };
}

/** Names go down both sides, in the order their dots go round, so no line crosses another. */
export function names<T extends { degrees: number }>(dots: T[]): (T & { side: "left" | "right"; y: number })[] {
  const place = (side: "left" | "right", list: T[]) => list.map((d, n) => ({ ...d, side, y: list.length === 1 ? 200 : 24 + (n * 352) / (list.length - 1) }));
  const byAngle = [...dots].sort((a, b) => a.degrees - b.degrees);
  return [...place("right", byAngle.filter((d) => d.degrees <= 180)), ...place("left", byAngle.filter((d) => d.degrees > 180).reverse())];
}

export const ringOf = (o: Outlook) => ring(o.percent / 100);
