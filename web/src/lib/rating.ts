// How a signal is judged. Agents choose the levels and quote the sentence behind each one; this code does the sum.
// The levels, the lines between them and the words are settings (a numbered version). Safe to use in the browser.

export const LEVELS = ["act_now", "look_closer", "watch", "low_priority"] as const; // highest first
export type Level = (typeof LEVELS)[number];
export type Kind = "opportunity" | "risk" | "rule";
export type Need = { id: string; name: string; evidence: number; priority: number };
type Line = { rice: number; need: number; proof?: number };
type Words = { name: string; means: string };
export type RatingRules = {
  reach: number[]; impact: number[]; effort: number[];
  /** Percent, for Proof 0 to 4. */
  confidence: number[];
  lines: { act_now: Line; look_closer: Line; watch: Line };
  needs: Need[];
  words: { reach: string[]; impact: string[]; confidence: string[]; effort: string[]; law_effort: string }
    & Record<Level, Words> & Record<Kind, Words & { top: string; do: string }>;
};
export type Judged = {
  reach: number; impact: number; effort: number; proof: number;
  /** Empty when the signal fits none of the needs. */
  need: string | null;
  /** The signal type "Law and rules". */
  law?: boolean;
  /** Only for a signal about an attack. */
  attack?: "confirmed" | "not_confirmed" | null;
};
export type Rating = { effort: number; confidence: number; rice: number; need: Need | null; needScore: number | null; level: Level | null; needsProof: boolean };

/** Decimal fractions such as 8.7 + 1 are not exact in a computer, so sums are settled at six places before a line is drawn. */
const exact = (n: number) => Math.round(n * 1e6) / 1e6;

export function rate(j: Judged, rules: RatingRules): Rating {
  const effort = j.law ? Math.min(...rules.effort) : j.effort;
  for (const [part, value] of [["reach", j.reach], ["impact", j.impact], ["effort", effort]] as const) {
    if (!rules[part].includes(value)) throw new Error(`${value} is not a level of ${part}`);
  }
  const confidence = rules.confidence[j.proof];
  if (confidence === undefined) throw new Error(`${j.proof} is not a Proof level`);
  const rice = exact((j.reach * j.impact * confidence) / 100 / effort);
  if (j.need === null) return { effort, confidence, rice, need: null, needScore: null, level: null, needsProof: false };

  const need = rules.needs.find((n) => n.id === j.need);
  if (!need) throw new Error(`No need is called ${j.need}`);
  const needScore = Math.min(10, exact(need.evidence + need.priority));
  const { act_now, look_closer, watch } = rules.lines;
  const reaches = (line: Line) => rice >= line.rice && needScore >= line.need;
  const proven = j.proof >= (act_now.proof ?? 0);
  let level: Level = reaches(act_now) && proven ? "act_now" : reaches(look_closer) ? "look_closer" : reaches(watch) ? "watch" : "low_priority";
  // An attack that no official record confirms this month stops at Watch, whatever the sum gives.
  if (j.attack === "not_confirmed" && (level === "act_now" || level === "look_closer")) level = "watch";
  return { effort, confidence, rice, need, needScore, level, needsProof: level === "look_closer" && reaches(act_now) && !proven };
}

/** The top level needs a second, blind rating that agrees, and a person's check of an AI company's own launch. */
export function settleRating(first: Rating, blind: Rating | undefined, ownLaunch = false): { level: Level | null; held: string | null } {
  if (first.level !== "act_now") return { level: first.level, held: null };
  const held = !blind ? "It has no second rating yet" : blind.level !== "act_now" ? "The second rating did not reach the top level"
    : ownLaunch ? "An AI company’s own launch waits for a person’s check" : null;
  return held ? { level: "look_closer", held } : { level: "act_now", held: null };
}

/** Gold for a gain, Critical risk for a danger that needs action now, and Act now for any other risk and for a rule. */
export const topName = (kind: Kind, impact: number, rules: RatingRules) =>
  kind === "risk" && impact < Math.max(...rules.impact) ? rules.words.act_now.name : rules.words[kind].top;
export const levelName = (level: Level, kind: Kind, impact: number, rules: RatingRules) => (level === "act_now" ? topName(kind, impact, rules) : rules.words[level].name);

/** Rounded only for the screen, with halves rounded up. */
export const shown = (n: number, places = 1) => String(Math.round(exact(n) * 10 ** places + 1e-7) / 10 ** places);
