// Stores the Skills page: the five fixed human skills, the six fixed rows about AI and people, and one month's skills and links.
import { add } from "./fill.ts";
import type { Db } from "./migrate.ts";

/** Fixed, and settled by the owner on 31 December 2026. */
const HUMAN = [
  ["critical_thinking", "Critical thinking", "Critical thinking and verification", "Check if AI is right"],
  ["judgment", "Judgment and ethics", "Judgment and ethical reasoning", "Decide what is fair, safe and wise"],
  ["people", "People skills", "Emotional and social intelligence", "Listen, explain and build trust"],
  ["creativity", "Creativity", "Creativity under constraint", "Find a fresh idea within real limits"],
  ["adaptability", "Adaptability", "Adaptability and agency", "Keep learning as work changes"],
] as const;
const AI_AND_PEOPLE = [
  ["governance", "Governance", "A first check against the rules", "What the rules are, and who answers for them"],
  ["security", "Security", "Sorting many alerts", "Any action that is hard to undo"],
  ["inputs", "Checking inputs", "Working through large, clean data", "If it is the right data, and if we may use it"],
  ["outputs", "Checking outputs", "Writing and running tests", "If it is true and makes sense"],
  ["ideas", "Ideas", "Many ideas, fast", "Which one is worth doing"],
  ["others", "Working with others", "Drafting replies", "How to handle a hard conversation"],
] as const;
export type HumanId = (typeof HUMAN)[number][0];
type RowId = (typeof AI_AND_PEOPLE)[number][0];

export type NewSkills = {
  details: Record<HumanId, { name: string; figure?: string; found: string; step: string; basis: "survey" | "not_scored"; source: [name: string, url: string] }[]>;
  rows: Record<RowId, { says: string; sources: [name: string, url: string, side: "supports" | "disagrees"][] }>;
  /** Themes by their short names. "on" lists what the skill rests on. */
  technical: { name: string; topic: string; themes: string[]; on: string[]; figure?: string; found: string; step: string; practice: string }[];
  /** "skill" is the technical skill's name. Left out when the theme has none this month. */
  links: { human: HumanId; signal: string; theme: string; skill?: string; reason: string }[];
  certifications: { name: string; provider: string; url: string; status: "open" | "restricted" | "retiring" | "closed"; theme: string; forWhom?: string; whyNow?: string; know?: string; checked?: string }[];
};

/** "idOf" turns a name in the lists above into the record's number; "themes" holds the themes by short name. */
export async function addSkills(db: Db, month: string, run: string, checked: string, themes: Map<string, string>, idOf: (key: string) => string, given: NewSkills): Promise<void> {
  const theme = (short: string) => themes.get(short) ?? fail(`No theme is called ${short}`);
  for (const [n, [id, name, full_name, explanation]] of HUMAN.entries()) {
    await add(db, "human_skill", { id, sort_order: n + 1, name, full_name, explanation });
    for (const [k, d] of given.details[id].entries()) await add(db, "human_skill_detail", { human_skill_id: id, sort_order: k + 1, name: d.name, figure: d.figure ?? null, found: d.found, first_step: d.step, basis: d.basis, source_name: d.source[0], source_url: d.source[1] });
  }
  for (const [n, [id, area, ai_does, people_decide]] of AI_AND_PEOPLE.entries()) {
    await add(db, "ai_people_row", { id, version: 1, sort_order: n + 1, area, ai_does, people_decide, disagreement: given.rows[id].says, approved_on: "2026-12-31" });
    for (const [name, url, side] of given.rows[id].sources) await add(db, "ai_people_source", { row_id: id, version: 1, name, url, side }, "row_id");
  }
  const skills = new Map<string, number>();
  for (const [n, s] of given.technical.entries()) {
    const id = await add(db, "skill", { issue_id: month, run_id: run, claims_checked_at: checked, live_at: checked, topic: s.topic, name: s.name, what_was_found: s.found, first_step: s.step, place: n + 1, figure: s.figure ?? null, practice: s.practice });
    skills.set(s.name, id);
    for (const short of s.themes) await add(db, "skill_theme", { skill_id: id, theme_id: theme(short) }, "skill_id");
    for (const one of s.on.map(idOf)) await add(db, "basis", { skill_id: id, [one.startsWith("R") ? "report_finding_id" : "item_id"]: one });
  }
  for (const l of given.links) {
    const { rows } = await db.query("select id from tracker.evidence where item_id = $1 order by made_at desc, id limit 1", [idOf(l.signal)]);
    await add(db, "skill_link", {
      issue_id: month, run_id: run, human_skill_id: l.human, item_id: idOf(l.signal), theme_id: theme(l.theme), skill_id: l.skill ? (skills.get(l.skill) ?? fail(`No skill is called ${l.skill}`)) : null,
      evidence_id: rows[0]?.id ?? null, reason: l.reason, checked_on: checked,
    });
  }
  for (const [n, c] of given.certifications.entries()) {
    await add(db, "learning_option", { name: c.name, provider: c.provider, url: c.url, status: c.status, what_to_know: c.know ?? null, last_checked: c.checked ?? null, theme_id: theme(c.theme), for_whom: c.forWhom ?? null, why_now: c.whyNow ?? null, sort_order: n + 1 });
  }
}

function fail(message: string): never {
  throw new Error(message);
}
