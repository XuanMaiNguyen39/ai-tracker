// Points and labels. This runs in code and never in an agent, so the same levels always give the same label.
// Weights and limits are settings (a scoring version), stored in the database.

export const QUESTIONS = ["result", "proof", "scale", "durability", "repeatability"] as const;
export type Question = (typeof QUESTIONS)[number];
export type Levels = Record<Question, number>;

/** Lowest to highest. The database uses the same order. */
export const LABELS = ["Unproven", "Watch", "Promising", "Gold"] as const;
export type Label = (typeof LABELS)[number];

export type ScoringVersion = {
  weights: Record<Question, number>;
  limits: {
    /** Fewest points each label needs. */
    points: { Gold: number; Promising: number; Watch: number };
    /** The best label allowed at each level, 0 to 4. */
    proof: Label[];
    result: Label[];
    /** Two scores of a Gold candidate may differ by this many points at most. */
    blindGap: number;
  };
};

/** Version 1, approved by the owner on 30 December 2026. */
export const VERSION_1: ScoringVersion = {
  weights: { result: 30, proof: 25, scale: 20, durability: 15, repeatability: 10 },
  limits: {
    points: { Gold: 70, Promising: 45, Watch: 20 },
    proof: ["Watch", "Watch", "Promising", "Gold", "Gold"],
    result: ["Watch", "Promising", "Gold", "Gold", "Gold"],
    blindGap: 10,
  },
};

/** Evidence of these kinds never raises Result, whatever the agent answers. */
export const CANNOT_RAISE_RESULT = ["funding", "platform_data"];

export function lowest(...labels: Label[]): Label {
  return LABELS[Math.min(...labels.map((label) => LABELS.indexOf(label)))]!;
}

export type Scored = { points: number; label: Label; heldBy: ("proof" | "result")[] };

/** Exact points (quarters, so no rounding error) and the lowest label that points, Proof and Result allow. */
export function score(levels: Levels, version: ScoringVersion): Scored {
  for (const question of QUESTIONS) {
    if (![0, 1, 2, 3, 4].includes(levels[question])) throw new Error(`${question} must be a whole number from 0 to 4`);
  }
  const { weights, limits } = version;
  const points = QUESTIONS.reduce((sum, question) => sum + levels[question] * weights[question], 0) / 4;
  const byPoints: Label =
    points >= limits.points.Gold ? "Gold"
    : points >= limits.points.Promising ? "Promising"
    : points >= limits.points.Watch ? "Watch"
    : "Unproven";
  const proof = limits.proof[levels.proof]!; // the levels were checked above
  const result = limits.result[levels.result]!;
  const label = lowest(byPoints, proof, result);
  const heldBy = label === byPoints ? [] : (["proof", "result"] as const).filter((q) => (q === "proof" ? proof : result) === label);
  return { points, label, heldBy: [...heldBy] };
}

/** For display only. Halves round up: 67.5 shows as 68. */
export const displayPoints = (points: number) => Math.floor(points + 0.5);

/** Result drops to 0 when nothing that supports it is allowed to raise it. */
export function allowedResult(level: number, kindsCited: string[]): number {
  return kindsCited.some((kind) => !CANNOT_RAISE_RESULT.includes(kind)) ? level : 0;
}

/** A Gold candidate stays Gold only if a second, blind score agrees. Without one it is held. */
export function settle(first: Scored, blind: Scored | undefined, version: ScoringVersion): { label: Label; heldReason: string | null } {
  if (first.label !== "Gold") return { label: first.label, heldReason: null };
  const heldReason =
    !blind ? "The second, blind score is missing"
    : Math.abs(first.points - blind.points) > version.limits.blindGap ? `The two scores differ by more than ${version.limits.blindGap} points`
    : blind.label !== "Gold" ? "The second, blind score falls short of Gold"
    : null;
  return { label: heldReason ? "Promising" : "Gold", heldReason };
}
