// What the owner's desk shows and does. The database allows nothing beyond this: see db/migrations/009_desk.sql.
import { atDesk } from "./database.ts";
import type { Label } from "./scoring.ts";

export type DeskItem = {
  id: string; status: string; title: string; organisation: string; topic: string; event_date: string; whats_new: string; action: string; label: Label | null; points: number | null; held_reason: string | null; held_back: string | null;
  evidence: { id: string; finding: string; figure: string | null; unit: string | null; passage: string | null; publisher: string; url: string | null; direction: string }[] | null;
};
export type DeskText = { kind: "advice" | "topic_reading" | "idea" | "skill"; id: number; month: string; heading: string; words: string };
export type DeskRun = {
  id: string; kind: string; month: string; state: string; step: string | null; cap_cents: number; cents: number; sessions: number; refused_answers: number; documents: number; unread: number;
  sources: { name: string; result: "read" | "missed" | "refused"; reason: string | null }[] | null;
};
export type DeskWork = { items: DeskItem[]; texts: DeskText[]; runs: DeskRun[] };

/** Null while the online database has not been given the desk yet, so the page can say so. */
export async function getDeskWork(): Promise<DeskWork | null> {
  try {
    return await atDesk(async (query) => ({
      items: await query<DeskItem>("select * from desk.items order by (status = 'candidate') desc, points desc nulls last, event_date desc, id"),
      texts: await query<DeskText>("select * from desk.texts order by month desc, kind, id"),
      runs: await query<DeskRun>("select * from desk.runs order by started_at desc, id desc limit 4"),
    }));
  } catch (error) {
    if (["42501", "3F000", "42P01"].includes((error as { code?: string }).code ?? "")) return null; // no right, no such place, no such view
    throw error;
  }
}

export type Decision = { kind: string; id: string; decision: string; reason: string | null; label: string | null };
export const decide = (d: Decision) => atDesk((query) => query("select desk.review($1, $2, $3, $4, $5)", [d.kind, d.id, d.decision, d.reason, d.label]));
export const finish = (month: string) => atDesk((query) => query("select desk.finish_month($1::date)", [month]));
