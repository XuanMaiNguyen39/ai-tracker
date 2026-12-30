// Says in words why a score has its label. The label itself always comes from the stored score.
import { displayPoints, LABELS, lowest, QUESTIONS, score, type Label, type Levels, type ScoringVersion } from "./scoring.ts";
import { count, list } from "./words.ts";

export const questionName = (q: string) => q[0]!.toUpperCase() + q.slice(1);

export function explain(levels: Levels & { label: Label; points: number; held_reason: string | null; override_reason: string | null }, version: ScoringVersion) {
  const { points } = levels;
  const need = version.limits.points;
  const byPoints: Label = points >= need.Gold ? "Gold" : points >= need.Promising ? "Promising" : points >= need.Watch ? "Watch" : "Unproven";
  const byProof = version.limits.proof[levels.proof]!;
  const byResult = version.limits.result[levels.result]!;
  const lines: string[] = [];
  const reached = [byProof, byResult, byPoints].filter((l) => l === "Gold").length;
  if (levels.label === "Gold") lines.push("All three tests allow Gold, and a second, blind score agreed.");
  else if (levels.override_reason) lines.push(`The owner lowered this label: ${levels.override_reason}`);
  else if (levels.held_reason) lines.push(`All three tests allow Gold, but it is held at ${levels.label}. ${levels.held_reason}.`);
  else {
    lines.push(`${count(reached)} of the three tests ${reached === 1 ? "allows" : "allow"} Gold. The lowest of the three sets the label.`);
    if (byProof === "Gold" && byResult === "Gold") {
      const nearly = QUESTIONS.filter((q) => levels[q] < 4 && score({ ...levels, [q]: levels[q] + 1 }, version).label === "Gold");
      if (nearly.length) lines.push(`One more level on ${list(nearly.map(questionName), "or")} would bring the points Gold needs.`);
    } else if (LABELS.indexOf(byPoints) > LABELS.indexOf(lowest(byProof, byResult))) lines.push("The points alone would allow a higher label.");
  }
  return { byPoints, byProof, byResult, text: lines.join(" "), rounded: Number.isInteger(points) ? null : `The screen rounds ${points} to ${displayPoints(points)}.` };
}
