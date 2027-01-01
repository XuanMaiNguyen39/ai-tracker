// Stores a signal's rating. The sum itself is in src/lib/rating.ts. Used by the monthly run and by the two loaders.
import versions from "../../generated/rating.json" with { type: "json" };
import { rate, settleRating, type Judged, type Kind, type RatingRules } from "../src/lib/rating.ts";
import { add } from "./fill.ts";
import type { Db } from "./migrate.ts";

export const RATING_VERSION = Object.keys(versions).at(-1)!;
export const RATING_RULES = (versions as Record<string, unknown>)[RATING_VERSION] as RatingRules;

/** The versions in settings.yaml. One already stored is left as it is. */
export async function addRatingVersions(db: Db): Promise<void> {
  for (const [id, rules] of Object.entries(versions as unknown as Record<string, RatingRules>)) {
    const { rows } = await db.query("insert into tracker.rating_version (id, rules) values ($1, $2) on conflict do nothing returning id", [id, JSON.stringify(rules)]);
    if (rows.length) for (const n of rules.needs) await db.query("insert into tracker.customer_need values ($1, $2, $3, $4, $5)", [id, n.id, n.name, n.evidence, n.priority]);
  }
}

export type NewRating = {
  item: string; run: string; kind: Kind; type: string; themes: string[];
  /** Levels in this order: reach, impact, effort, Proof. */
  levels: [number, number, number, number];
  need: string | null;
  blind?: [number, number, number, number];
  reasons?: { reach?: string; impact?: string; effort?: string };
  evidence: string[];
  attack?: { confirmedOn: string; evidence: string; by: "code" | "owner" } | "not_confirmed";
  ownLaunch?: boolean;
};

export async function addRating(db: Db, r: NewRating): Promise<number> {
  const law = r.type === "Law and rules";
  await db.query("update tracker.item set kind = $2, signal_type = $3 where id = $1", [r.item, r.kind, r.type]);
  for (const [n, theme] of r.themes.entries()) await db.query("insert into tracker.item_theme (item_id, theme_id, main) values ($1, $2, $3) on conflict do nothing", [r.item, theme, n === 0]);
  const attack = r.attack === undefined ? null : r.attack === "not_confirmed" ? r.attack : ("confirmed" as const);
  const judged = ([reach, impact, effort, proof]: number[]): Judged => ({ reach: reach!, impact: impact!, effort: effort!, proof: proof!, need: r.need, law, attack });
  const word = (part: "reach" | "impact" | "effort", value: number) => (part === "effort" && law ? RATING_RULES.words.law_effort : RATING_RULES.words[part][RATING_RULES[part].indexOf(value)]!);
  const insert = async (levels: number[], by: string, more: Record<string, unknown>) => {
    const j = judged(levels);
    const sum = rate(j, RATING_RULES);
    const id = await add(db, "item_rating", {
      item_id: r.item, run_id: r.run, rating_version: RATING_VERSION, rated_by: by, agent_version: "trial", reach: j.reach, impact: j.impact, effort: sum.effort, proof: j.proof, need: j.need,
      reach_reason: r.reasons?.reach ?? word("reach", j.reach), impact_reason: r.reasons?.impact ?? word("impact", j.impact), effort_reason: r.reasons?.effort ?? word("effort", sum.effort),
      confidence: sum.confidence, rice: sum.rice, need_evidence: sum.need?.evidence ?? null, need_priority: sum.need?.priority ?? null, need_score: sum.needScore, level: sum.level, needs_proof: sum.needsProof, attack,
      ...(typeof r.attack === "object" ? { attack_confirmed_on: r.attack.confirmedOn, attack_evidence_id: r.attack.evidence, attack_confirmed_by: r.attack.by } : {}), ...more,
    });
    await db.query("insert into tracker.rating_evidence (rating_id, part, evidence_id, evidence_revision) select $1, part, e, 1 from unnest(array['reach', 'impact', 'confidence', 'effort']) part, unnest($2::text[]) e", [id, r.evidence]);
    return id as number;
  };
  const pair = r.blind ? await insert(r.blind, "blind_agent", {}) : null;
  const { level, held } = settleRating(rate(judged(r.levels), RATING_RULES), r.blind && rate(judged(r.blind), RATING_RULES), r.ownLaunch);
  const id = await insert(r.levels, "agent", { level, held_reason: held, blind_pair_id: pair });
  await db.query("update tracker.item set current_rating_id = $2 where id = $1", [r.item, id]);
  return id;
}
