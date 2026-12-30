// Shared by the two loaders, sample.ts and trial.ts. Everything goes in through the same rules as real data.
import { QUESTIONS, score, settle, VERSION_1, type Levels } from "../src/lib/scoring.ts";
import type { Db } from "./migrate.ts";

/** Runs one loader on an empty database, all or nothing. */
export async function fillEmpty(db: Db, fill: (db: Db) => Promise<void>): Promise<void> {
  const { rows } = await db.query("select count(*)::int as n from tracker.source");
  if (rows[0]!.n > 0) throw new Error("This database already has records. This data only goes into an empty one");
  await db.exec("begin; set local search_path = tracker");
  try {
    await fill(db);
    await db.exec("commit");
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

export async function add(db: Db, table: string, row: Record<string, unknown>, returning = "id"): Promise<any> {
  const names = Object.keys(row);
  const { rows } = await db.query(
    `insert into tracker.${table} (${names.join(", ")}) values (${names.map((_, i) => `$${i + 1}`).join(", ")}) returning ${returning}`,
    Object.values(row).map((v) => (v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v)),
  );
  return rows[0]![returning];
}

type NewScore = {
  item: string;
  run: string;
  /** Result, proof, scale, durability, repeatability. */
  levels: number[];
  /** A second, blind score, which a Gold candidate needs. */
  blind?: number[];
  reasons?: string[];
  evidence: string[];
};

/** Works out the label with the real scoring code, and marks the score as a trial one. */
export async function addScore(db: Db, { item, run, levels, blind, reasons, evidence }: NewScore): Promise<number> {
  const insert = async (given: number[], by: string, more: Record<string, unknown>) => {
    const byQuestion = Object.fromEntries(QUESTIONS.map((q, i) => [q, given[i]])) as Levels;
    const { rows } = await db.query("select level_wording as wording from tracker.scoring_version where id = 'v1'");
    const id = await add(db, "score", {
      item_id: item, run_id: run, scoring_version: "v1", scored_by: by, agent_version: "trial", model: "none", ...byQuestion,
      ...Object.fromEntries(QUESTIONS.map((q, i) => [`${q}_reason`, reasons?.[i] ?? `${rows[0]!.wording[q][byQuestion[q]]}.`])), ...more,
    });
    for (const question of QUESTIONS) for (const e of evidence) await add(db, "score_evidence", { score_id: id, question, evidence_id: e, evidence_revision: 1 }, "score_id");
    return id as number;
  };
  const scored = (given: number[]) => score(Object.fromEntries(QUESTIONS.map((q, i) => [q, given[i]])) as Levels, VERSION_1);
  const first = scored(levels);
  const second = blind && scored(blind);
  const pair = blind && second ? await insert(blind, "blind_agent", { points: second.points, label: second.label }) : null;
  const { label, heldReason } = settle(first, second, VERSION_1);
  return insert(levels, "agent", { points: first.points, label, held_reason: heldReason, blind_pair_id: pair });
}
