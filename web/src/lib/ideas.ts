// The Ideas page: its records, the order of our best guesses, and the choices in "Try your own". Safe to use in the browser.
import type { Kind } from "./rating.ts";
import type { Reader } from "./words.ts";

export const ANGLES = ["affected", "best_worst", "closer", "lasts"] as const;
export type Angle = (typeof ANGLES)[number];
export type Outcome = "kept" | "dropped" | "merged";
export type Reason = "free_version" | "evidence_against" | "guesswork" | "too_slow";
export type Does = "explain" | "track" | "automate" | "challenge";
export type Effort = "under_a_week" | "several_weeks";
export type Timing = "soon" | "this_year" | "no_rush";

export const ANGLE_WORDS: Record<Angle, { name: string; what: string }> = {
  affected: { name: "Who is affected", what: "Who feels it, where they get stuck, and why it matters." },
  best_worst: { name: "Best and worst", what: "What could go wrong, and how people get around it." },
  closer: { name: "Bring it closer", what: "What it means for one place or industry. We use New Zealand." },
  lasts: { name: "What lasts", what: "The part of the problem that will still be here next year." },
};
export const DOES: Record<Does, { name: string; what: string }> = {
  explain: { name: "Explain", what: "Help people understand it." }, track: { name: "Track", what: "Show how something changes." },
  automate: { name: "Automate", what: "Let software do part of the work." }, challenge: { name: "Challenge", what: "Question whether it is right." },
};
export const EFFORT: Record<Effort, { name: string; what: string }> = {
  under_a_week: { name: "Under a week", what: "One person can make a first version alone." }, several_weeks: { name: "Several weeks", what: "It needs someone else’s data, permission or live systems." },
};
export const TIMING: Record<Timing, { name: string; what: string }> = {
  soon: { name: "Soon", what: "Something will change within 3 months." }, this_year: { name: "This year", what: "Something will change in 3 to 12 months." }, no_rush: { name: "No rush", what: "Later than that, or no known date." },
};
/** What makes an idea worth making, by how soon it matters and how long it takes. */
export const WORTH: Record<Timing, Record<Effort, { name: string; says: string }>> = {
  soon: { under_a_week: { name: "Quick win", says: "Ready before the news moves on." }, several_weeks: { name: "Tight", says: "The news may move on before it is ready." } },
  this_year: { under_a_week: { name: "Head start", says: "Ready well before the change." }, several_weeks: { name: "Worth planning", says: "Enough time if you start now." } },
  no_rush: { under_a_week: { name: "Strong time power", says: "Quick to make, and it stays useful." }, several_weeks: { name: "Room to do it well", says: "No date is pushing you." } },
};

export type PathIdea = {
  id: number; item_id: string; angle: Angle; saw: string; saw_link: string | null; name: string; says: string;
  outcome: Outcome; reason: Reason | null; outcome_note: string | null; merged_into: number | null; free_checked_on: string | null; free_link: string | null;
  does: Does | null; form: string | null; effort: Effort | null; timing: Timing | null;
  example_note: string | null; example_points: number | null; example_count: number; rank: number | null; /** Why a best guess stays, moves or is new. */ standing: string | null;
};
export type IdeaSignal = { id: string; name: string; kind: Kind | null; /** Its level, in words. */ level: string; hollow: boolean; theme: string; question: string; ideas: PathIdea[]; options: IdeaOption[] };
/** What opens when a visitor chooses an idea. Every sentence and address comes from the researched file. */
export type Brief = {
  pitch: string; figures: { figure: string; meaning: string }[]; results: { who: string; what: string; told_by: string; link: string }[]; not_proven: string; not_proven_link: string | null; how: string[];
  areas: { name: string; what: string }[]; tools: { name: string; what: string; link: string }[]; search_words: string[]; start_here: string; discuss: string[];
};
/** One of the ideas a visitor chooses from. Its score and example come from the idea's stored path. */
export type IdeaOption = {
  id: number; item_id: string; name: string; says: string; good_to_know: string | null; tag: "recommended" | "customer" | null; effort: Effort; timing: Timing; estimated: boolean;
  does: Does | null; form: string | null; points: number | null; example: string | null; standing: string | null; /** Empty until it is researched. */ brief: Brief | null;
};
/** One line in the list a visitor starts their own idea from. */
export type Choice = { id: string; name: string; fact: string; kind: Kind | null; level: string; theme: string };

/** An idea that takes several weeks is too slow for a story that changes within three months. */
export const tooSlow = (effort: Effort | null, timing: Timing | null) => effort === "several_weeks" && timing === "soon";

/** Within 3 months of the month's end is soon, up to 12 is this year, and later or no date is no rush. */
export function timingOf(next: string | null, month: string): Timing {
  if (!next) return "no_rush";
  const end = (more: number) => { const d = new Date(`${month}T00:00:00Z`); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1 + more, 0)).toISOString().slice(0, 10); };
  return next <= end(3) ? "soon" : next <= end(12) ? "this_year" : "no_rush";
}

type Ranked = Pick<PathIdea, "outcome" | "effort" | "timing" | "example_points" | "example_count">;
/** Our best guesses: effort and timing only rule ideas out. Then the proof of the best real example decides, and more independent examples settle a tie. */
export const rankIdeas = <T extends Ranked>(ideas: T[]): T[] =>
  ideas.filter((i) => i.outcome === "kept" && !tooSlow(i.effort, i.timing) && (i.example_points ?? 0) > 0)
    .sort((a, b) => b.example_points! - a.example_points! || b.example_count - a.example_count).slice(0, 3);

/** The visitor's own ideas, strongest proof first. Ideas without a score follow in the page's order. */
export const byProof = <T extends Pick<IdeaOption, "points">>(ideas: T[]): T[] => [...ideas].sort((a, b) => (b.points ?? 0) - (a.points ?? 0));

/** A brief as plain text, for the copy button. */
export function briefText({ name, says, brief: b }: { name: string; says: string; brief: Brief }): string {
  const part = (title: string, lines: string[]) => `${title}:\n${lines.map((l) => `- ${l}`).join("\n")}`;
  return [
    `${name}\n${says}`, `${b.pitch}\n${b.figures.map((f) => `- ${f.figure} ${f.meaning}`).join("\n")}`,
    part("Who has seen results", b.results.map((r) => `${r.who}: ${r.what} (${r.told_by}) ${r.link}`)), `What this does not prove: ${[b.not_proven, b.not_proven_link].filter(Boolean).join(" ")}`,
    part("How to make it worth it", b.how), part("Areas to look into", b.areas.map((a) => `${a.name}: ${a.what}`)), part("Tools to look into", b.tools.map((t) => `${t.name}: ${t.what} ${t.link}`)),
    `Words to search: ${b.search_words.join(", ")}`, `Start here: ${b.start_here}`, part("Talk about it", b.discuss),
  ].join("\n\n");
}

// Try your own ---------------------------------------------------------------------------------------------------
export const CHOICES = {
  kind: ["What if", "Who loses if"],
  ask0: ["small firms never hear about it?", "everyone in [industry] had to do it next year?", "it became ten times cheaper?", "it stopped working for a day?"],
  ask1: ["only large firms can afford it?", "nobody checks the results?", "the people doing this work today are not retrained?", "the rules change halfway?"],
  place: ["New Zealand", "Australia", "United Kingdom", "European Union", "United States"],
  industry: ["Consulting", "Software", "Finance", "Health", "Education", "Retail", "Government", "Construction", "Farming"],
  who: ["New staff", "Small firms", "Customers", "Managers", "People who check AI’s work", "Students"],
  help: ["Understand what changed", "Do it faster", "Check it is right", "Choose what to buy"],
  wrong: ["It gives wrong answers", "Private data gets out", "It costs more than it saves", "People stop using it", "A rule is broken"],
  around: ["A checklist before you start", "A second check by a person", "A simple way to go back to the old method"],
  closer: ["A plain guide for [industry] in [place]", "A list of who in [place] already does this", "A workshop for [industry] firms", "A comparison of the rules in [place] with those elsewhere"],
  lasts: ["How to choose one", "How to measure if it works", "How to train people for it", "How to stay safe while using it"],
  does: ["Explain", "Track", "Automate", "Challenge"],
  form: ["Dashboard", "Small website", "Booklet", "Workshop", "Pitch deck", "Prototype"],
  effort: ["Under a week", "Several weeks"],
  timing: ["Within 3 months", "In 3 to 12 months", "Later, or no date"],
  proof: ["An independent study measured it", "A named company measured it", "A seller claims it", "Nobody yet that I found", "I have not looked"],
  test: ["Show a one-page sketch to three people", "Do it by hand for one person", "Try it on five old examples", "Ask one firm if it would pay"],
} as const;
export const HINTS = {
  signal: "Start with one marked Act now or Look closer, or one about work you know.", kind: "“What if” finds new things to build. “Who loses” finds people who need help.",
  ask0: "Pick the one that surprises you most.", ask1: "Think of one real person, not a group.", place: "Choose the place whose rules and people you know best.", industry: "Choose the one where you could ask someone a question this week.",
  affected: "Ask who gets stuck first, and what they do today instead.", best_worst: "Name the worst likely result, then the cheapest way to avoid it.", closer: "Ask what is different in [place]: the rules, the size of firms, or the cost.", lasts: "Ask what people will still search for next year.",
  drop: "Search for your idea with the words “free template” or “open source”. Then open the signal and read what goes against it.", pick: "Pick the one where you can name a person who would use it this week.",
  does: "People are confused: explain. It keeps changing: track. It is slow and repeated: automate. It is unfair or risky: challenge.", form: "Explain: booklet, workshop or small website. Track: dashboard. Automate: prototype. Challenge: pitch deck or small website.",
  effort: "Choose several weeks if you need anyone else’s data, permission or live systems.", timing: "Look for a date in the signal, such as a law starting or the next survey.", proof: "Open the signal’s evidence first. “Nobody yet” is an honest answer.", test: "Choose the one you could finish this week.",
};
/** The forms that suit each kind of idea. */
export const FITS: Record<string, readonly string[]> = { Explain: ["Booklet", "Workshop", "Small website"], Track: ["Dashboard"], Automate: ["Prototype"], Challenge: ["Pitch deck", "Small website"] };
export const DROPS = ["a free version exists", "the evidence points against it", "it would be guesswork", "merged with another idea"] as const;

export type Own = Partial<Record<Exclude<keyof typeof CHOICES, "ask0" | "ask1"> | "signal" | "ask" | "affected" | "best_worst" | "whoDid" | "changed" | "link", string>> & { drops?: Partial<Record<Angle, string>>; pick?: Angle };
export const lower = (s: string) => (s ? s[0]!.toLowerCase() + s.slice(1) : s);
/** Puts the visitor's own place and industry into a choice. */
export const filled = (words: string, own: Own) => words.replace("[place]", own.place || "your place").replace("[industry]", own.industry ? lower(own.industry) : "your industry");
export const affectedLine = (who = "", help = "") => (who || help ? `Help ${who ? lower(who) : "people"} ${help ? lower(help) : "with this"}` : "");
export const worstLine = (wrong = "", around = "") => (around ? around + (wrong ? `, in case ${lower(wrong)}` : "") : wrong ? `A way round this: ${lower(wrong)}` : "");
/** A new place or industry also goes into any line that came from a choice. A line the visitor typed is left alone. */
export function withPlace(own: Own, more: Own): Own {
  const next = { ...own, ...more };
  for (const [key, options] of Object.entries(CHOICES) as [keyof typeof CHOICES, readonly string[]][]) {
    if (key === "ask0" || key === "ask1" || key in more || !own[key]) continue;
    const from = options.find((o) => /\[(place|industry)\]/.test(o) && filled(o, own) === own[key]);
    if (from) next[key] = filled(from, next);
  }
  return next;
}
export const written = (own: Own) => ANGLES.filter((a) => own[a]?.trim());
export const keptOwn = (own: Own) => written(own).filter((a) => !own.drops?.[a]);
export const isLate = (own: Own) => own.effort === "Several weeks" && own.timing === "Within 3 months";
export const someoneDidIt = (own: Own) => Boolean(own.proof) && !/^(Nobody|I have)/.test(own.proof!);

/** The visitor's idea as plain text, for the copy button. */
export function summary(own: Own): string {
  const lines: string[] = [];
  const add = (label: string, words?: string) => { if (words?.trim()) lines.push(`${label}: ${words.trim()}`); };
  add("Idea", own.pick && keptOwn(own).includes(own.pick) ? own[own.pick] : "");
  add("Signal", own.signal);
  add("Question", own.ask ? `${own.kind || "What if"} ${own.ask}` : "");
  add("Place", own.place); add("Industry", own.industry);
  for (const a of written(own)) { const why = own.drops?.[a]; add(ANGLE_WORDS[a].name, own[a] + (why ? ` (${why.startsWith("merged") ? "" : "dropped: "}${why})` : "")); }
  add("What it does", own.does); add("Form", own.form); add("Effort", own.effort); add("Timing", own.timing);
  if (isLate(own)) lines.push("Check: this may arrive too late.");
  add("Proof", [own.proof, ...(someoneDidIt(own) ? [own.whoDid, own.changed, own.link] : [])].filter(Boolean).join(". "));
  add("First test", own.test);
  return lines.join("\n\n");
}
