// How likely a theme's claim is to come true, given the signals so far. This runs in code and never in an agent.
// The weights and limits are settings (a numbered version). The method is in the specification, on the Radar method tab.

export type Direction = "supports" | "contradicts" | "neither";
export type Signal = {
  id: string;
  /** The study, event or announcement behind it. Ten articles about one study share one origin. */
  origin: string;
  direction: Direction;
  bearing: "direct" | "indirect";
  /** 0 opinion, 1 vendor claim, 2 survey or own estimate, 3 measured result, 4 independent study. */
  proof: number;
  /** A company measuring a product it sells, whatever the Proof level. */
  vendor?: boolean;
};

export type Rules = {
  /** How much more likely this evidence is if the claim is true than if it is false, for Proof 0 to 4. */
  weights: number[];
  /** An indirect signal's weight is raised to this power. A half is the square root. */
  indirect: number;
  /** The most that vendor claims together may multiply or divide the odds by in a month. */
  vendorCeiling: number;
  /** The same for all signals together. */
  monthCeiling: number;
  lowest: number;
  highest: number;
  /** Independent signals needed before an outlook is shown. */
  enough: number;
  /** The range: how many times the sum is repeated, how much weaker or stronger the weights get, and the share of results inside. */
  range: { draws: number; weaker: number; stronger: number; inside: number };
};

export type Month = {
  rules: Rules;
  /** Only this month's new signals. A quiet month is an empty list. */
  signals: Signal[];
  /** Ids of earlier signals taken back this month: the study was withdrawn, or the owner rejected it. */
  removed?: string[];
};

/** What one origin did this month. The factors are what it multiplied the odds by, before and after the ceilings. */
export type Effect = { origin: string; signal: string | null; vendor: boolean; factor: number; applied: number; why: "new" | "stronger report" | "reversed" | "taken back" };
export type Step = {
  before: number;
  after: number;
  low: number;
  high: number;
  /** Separate origins so far, over all months, that point one way or the other. */
  independent: number;
  /** False means the page says "too early to say" and shows no arrow. */
  enough: boolean;
  effects: Effect[];
  /** Origins where two equally strong reports disagree. The owner decides, and until then nothing changes. */
  undecided: string[];
  hit: ("vendor ceiling" | "month ceiling" | "never certain")[];
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const logOdds = (p: number) => Math.log(p / (1 - p));
const chance = (log: number) => 1 / (1 + Math.exp(-log));
const isVendor = (s: Signal) => s.vendor || s.proof === 1;

/** Working in logarithms turns multiplying the odds into adding. Above zero raises the outlook. */
function push(s: Signal, rules: Rules): number {
  const weight = rules.weights[s.proof];
  if (weight === undefined) throw new Error("Proof must be a whole number from 0 to 4");
  return { supports: 1, contradicts: -1, neither: 0 }[s.direction] * Math.log(weight) * (s.bearing === "indirect" ? rules.indirect : 1);
}

type Move = { month: number; by: number; vendor: boolean };

/** The share of each move that is left after the ceilings. Everything under a ceiling shrinks in the same proportion. */
function ceilings(moves: { by: number; vendor: boolean }[], rules: Rules) {
  const share = (total: number, most: number) => (Math.abs(total) > most ? most / Math.abs(total) : 1);
  const sum = (vendor: boolean) => moves.reduce((n, m) => (m.vendor === vendor ? n + m.by : n), 0);
  const vendors = share(sum(true), Math.log(rules.vendorCeiling));
  const all = sum(true) * vendors + sum(false);
  const month = share(all, Math.log(rules.monthCeiling));
  return { total: all * month, vendors, month, left: (vendor: boolean) => month * (vendor ? vendors : 1) };
}

/** The same seed always gives the same numbers, so a stored range can be worked out again. */
function dice(seed: string): () => number {
  let a = 2166136261;
  for (const letter of seed) a = Math.imul(a ^ letter.codePointAt(0)!, 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Everything known about one origin. "applied" is what it has added to the logarithm of the odds, after the ceilings. */
type Origin = { signals: Signal[]; best: Signal | null; applied: number };
const newOrigin = (): Origin => ({ signals: [], best: null, applied: 0 });

/** The strongest report. Null when there is none, or when equally strong ones disagree. */
function strongest(signals: Signal[], rules: Rules): Signal | null {
  const most = Math.max(0, ...signals.map((s) => Math.abs(push(s, rules))));
  const top = most === 0 ? [] : signals.filter((s) => Math.abs(push(s, rules)) === most);
  return top.every((s) => s.direction === top[0]!.direction) ? top[0] ?? null : null;
}

/**
 * Works out every month in turn from the starting outlook. Published months never change: a later report, a withdrawal or a
 * rejection is settled in the month it arrives, against what was really applied before.
 * "background" is evidence from before the starting outlook. It counts as known, so it moves nothing by itself.
 */
export function outlook(start: number, months: Month[], seed: string, background: Signal[] = []): Step[] {
  const known = new Map<string, Origin>();
  const moves = new Map<string, Move[]>();
  const steps: Step[] = [];
  let now = start;
  if (months.length) for (const s of background) {
    const origin = known.get(s.origin) ?? newOrigin();
    known.set(s.origin, origin);
    origin.signals.push(s);
    origin.best = strongest(origin.signals, months[0]!.rules);
    origin.applied = origin.best ? push(origin.best, months[0]!.rules) : 0;
  }

  for (const [month, { rules, signals, removed = [] }] of months.entries()) {
    const before = now;
    if (!(before >= rules.lowest && before <= rules.highest)) throw new Error("An outlook must lie inside the limits");
    const size = (s: Signal | null) => (s ? Math.abs(push(s, rules)) : 0);
    const found: (Omit<Effect, "factor" | "applied"> & { by: number })[] = [];
    const undecided: string[] = [];
    for (const s of signals) known.set(s.origin, known.get(s.origin) ?? newOrigin());

    for (const [name, origin] of known) {
      const fresh = signals.filter((s) => s.origin === name && !removed.includes(s.id));
      const lost = origin.signals.some((s) => removed.includes(s.id));
      if (!fresh.length && !lost) continue;
      const old = origin.best;
      const oldStands = old !== null && !removed.includes(old.id);
      origin.signals = [...origin.signals.filter((s) => !removed.includes(s.id)), ...fresh];
      const best = strongest(origin.signals, rules);
      const most = Math.max(0, ...origin.signals.map(size));
      if (!best && most > 0 && !(oldStands && most > size(old))) undecided.push(name);
      if (oldStands && (!best || size(best) <= size(old))) continue; // equal or weaker, or a tie the owner has to settle
      origin.best = best;
      if (old && best && best.direction === old.direction && size(best) === size(old)) continue; // the same report from another place
      const by = (best ? push(best, rules) : 0) - origin.applied;
      if (Math.abs(by) < 1e-12) continue;
      found.push({ origin: name, signal: best?.id ?? null, vendor: isVendor(best ?? old!), by,
        why: !oldStands && old ? "taken back" : !old ? "new" : best!.direction === old.direction ? "stronger report" : "reversed" });
    }

    const { total, vendors, month: all, left } = ceilings(found, rules);
    const effects = found.map(({ by, ...one }): Effect => {
      const origin = known.get(one.origin)!;
      origin.applied += by * left(one.vendor);
      moves.set(one.origin, [...(moves.get(one.origin) ?? []), { month, by, vendor: one.vendor }]);
      return { ...one, factor: Math.exp(by), applied: Math.exp(by * left(one.vendor)) };
    });
    const free = chance(logOdds(before) + total);
    now = total === 0 ? before : clamp(free, rules.lowest, rules.highest);
    const independent = [...known.values()].filter((o) => o.best).length;
    const [low, high] = spread(start, months.slice(0, month + 1).map((m) => m.rules), [...moves.values()], `${seed}:${month}`);
    steps.push({
      before, after: now, low: Math.min(low, now), high: Math.max(high, now), independent, enough: independent >= rules.enough, effects, undecided,
      hit: [...(vendors < 1 ? ["vendor ceiling" as const] : []), ...(all < 1 ? ["month ceiling" as const] : []), ...(total !== 0 && now !== free ? ["never certain" as const] : [])],
    });
  }
  return steps;
}

/** Repeats the whole sum with different mixes of the evidence and weaker or stronger weights. It cannot show a wrong starting point. */
function spread(start: number, months: Rules[], origins: Move[][], seed: string): [number, number] {
  if (!origins.length) return [start, start];
  const { draws, weaker, stronger, inside } = months.at(-1)!.range;
  const random = dice(seed);
  const results: number[] = [];
  for (let n = 0; n < draws; n++) {
    const strength = weaker + (stronger - weaker) * random();
    const byMonth: { by: number; vendor: boolean }[][] = months.map(() => []);
    for (let i = 0; i < origins.length; i++) {
      for (const m of origins[Math.floor(random() * origins.length)]!) byMonth[m.month]!.push({ by: m.by * strength, vendor: m.vendor });
    }
    results.push(byMonth.reduce((p, moves, i) => clamp(chance(logOdds(p) + ceilings(moves, months[i]!).total), months[i]!.lowest, months[i]!.highest), start));
  }
  results.sort((a, b) => a - b);
  const at = (share: number) => results[Math.round(share * (draws - 1))]!;
  return [at((1 - inside) / 2), at((1 + inside) / 2)];
}

/** The three rings, from the outlook as the page shows it. */
export type Ring = "Likely" | "Uncertain" | "Unlikely";
export function ring(outlook: number): Ring {
  const shown = Math.round(outlook * 100);
  return shown >= 60 ? "Likely" : shown >= 40 ? "Uncertain" : "Unlikely";
}

export const USE = ["Emerging", "In use", "Spreading", "Common"] as const;
/** The highest Scale level that at least two independent items with Proof 2 or better have reached. Null when there are not two yet. */
export function howWidelyUsed(items: { origin: string; proof: number; scale: number }[]): (typeof USE)[number] | null {
  const best = new Map<string, number>();
  for (const i of items) if (i.proof >= 2) best.set(i.origin, Math.max(best.get(i.origin) ?? 0, i.scale));
  const second = [...best.values()].sort((a, b) => b - a)[1];
  return second === undefined ? null : USE[Math.max(0, second - 1)]!;
}

/** A new reading is a signal only if it moved by more than the margin of error of the change. Without both margins it moves nothing. */
export function moved(before: { value: number; margin: number | null }, after: { value: number; margin: number | null }): boolean {
  if (before.margin === null || after.margin === null) return false;
  return Math.abs(after.value - before.value) > Math.hypot(before.margin, after.margin);
}
