// Corrects records that are already on the pages. Nothing is rewritten: the old record is withdrawn or replaced, and stays stored.
import { add } from "./fill.ts";
import type { Db } from "./migrate.ts";

type Row = Record<string, any>;
type Found = { source_id: string; url: string; title: string; published: string; figure: string | null; unit: string | null; finding: string; passage: string };
export type Corrections = {
  /** Wrong evidence about a signal. The new evidence can come from another source, so it gets its own number. */
  evidence?: { id: string; why: string; now: Found; /** What the old source still shows, when the new one does not cover it. */ still?: Found }[];
  /** Texts of a signal. {{E-0005}} is the figure of the evidence that replaced E-0005. */
  texts?: { item: string; kind: string; body: string }[];
  /** The warning on an idea's way forward, by the idea's name. */
  warnings?: { idea: string; now: { who: string; found: string; instead: string; link: string; news?: string } }[];
  /** The study an idea rests on, by the idea's name: what we saw, and the example beside its first step. Its rank and points stay. */
  studies?: { idea: string; saw: string; link: string; note: string; example: { who: string; found: string; limits: string; link: string } }[];
  /** Signals of the Ideas page that were marked as samples, and rest on real evidence. */
  real?: string[];
  examples?: { theme: string; name: string; why: string; what: string; source: [name: string, date: string, url: string] }[];
};

export async function correct(db: Db, month: string, run: string, today: string, c: Corrections): Promise<void> {
  const one = async (what: string, sql: string, values: unknown[]): Promise<Row> => {
    const { rows } = await db.query<{ row: Row }>(`select to_jsonb(x) as row from (${sql}) x`, values);
    if (rows.length !== 1) throw new Error(`Expected one record for ${what}, and found ${rows.length}`);
    return rows[0]!.row;
  };
  const replaced = new Map<string, string>();
  for (const { id, why, now, still } of c.evidence ?? []) {
    const { id: _, made_at, ...old } = await one(id, "select * from evidence e where id = $1 and check_result = 'passed' and not exists (select from evidence x where x.id = e.id and x.revision > e.revision)", [id]);
    // A counted signal moves a chance, so it is corrected through the month's own steps.
    if ((await db.query("select from signal where evidence_id = $1", [id])).rows.length) throw new Error(`${id} is a counted signal, so it is not corrected here`);
    const made: string[] = [];
    for (const [n, f] of [now, ...(still ? [still] : [])].entries()) {
      const document_id = await add(db, "document", { source_id: f.source_id, run_id: run, title: f.title, url: f.url, published: f.published, fingerprint: `corrects-${id}-${n + 1}`, read_state: "read" });
      made.push(await add(db, "evidence", {
        ...old, revision: 1, run_id: run, document_id, source_id: f.source_id, url: f.url, published: f.published, checked: today, figure: f.figure, unit: f.unit, finding: f.finding, supporting_passage: f.passage,
      }));
      await db.query("insert into item_source (item_id, source_id, url) values ($1, $2, $3) on conflict do nothing", [old.item_id, f.source_id, f.url]);
    }
    await add(db, "evidence", { ...old, id, revision: old.revision + 1, run_id: run, checked: today, check_result: "failed", supporting_passage: `Withdrawn and replaced by ${made.join(" and ")}. ${why}` });
    replaced.set(id, made[0]!);
  }
  for (const { item, kind, body } of c.texts ?? [])
    await add(db, "text_block", { item_id: item, run_id: run, kind, claims_checked_at: today, live_at: today, body: body.replace(/\{\{(E-\d+)\}\}/g, (_, id) => {
      if (!replaced.has(id)) throw new Error(`${id} was not replaced here`);
      return `{{evidence:${replaced.get(id)}.figure}}`;
    }) });
  /** Puts a new record of an idea's way forward beside the old one, which is kept. */
  const again = async (idea: string, changes: Row) => {
    const { id, ...old } = await one(idea, "select * from idea where issue_id = $1 and title = $2 and path_id is not null and replaced_at is null", [month, idea]);
    await db.query("update idea set replaced_at = now() where id = $1", [id]);
    const made = await add(db, "idea", { ...old, run_id: run, claims_checked_at: today, live_at: today, resources: JSON.stringify(old.resources), ...changes });
    await db.query("insert into basis (idea_id, item_id, report_finding_id) select $2, item_id, report_finding_id from basis where idea_id = $1", [id, made]);
  };
  for (const { idea, now } of c.warnings ?? []) await again(idea, { warning_case: now });
  for (const { idea, saw, link, note, example } of c.studies ?? []) {
    await one(idea, "select id from idea_path where issue_id = $1 and name = $2", [month, idea]);
    await db.query("update idea_path set saw = $3, saw_link = $4, example_note = $5 where issue_id = $1 and name = $2", [month, idea, saw, link, note]);
    await again(idea, { similar_example: example });
  }
  for (const item of c.real ?? []) {
    await one(item, "select item_id from idea_signal where issue_id = $1 and item_id = $2 and sample and exists (select from pilot.evidence where item_id = $2 and url is not null)", [month, item]);
    await db.query("update idea_signal set sample = false where issue_id = $1 and item_id = $2", [month, item]);
  }
  for (const { theme, name, why, what, source: [source_name, source_date, source_url] } of c.examples ?? []) {
    const { id, sort_order, ...old } = await one(name, "select * from pilot.theme_examples where theme_id = $1 and name = $2", [theme, name]);
    await add(db, "retired", { record_type: "theme_example", record_id: id, why, retired_on: today }, "record_id");
    const last = await one(theme, "select max(sort_order) as n from theme_example where theme_id = $1 and from_month = $2", [theme, old.from_month]);
    await add(db, "theme_example", { ...old, sort_order: last.n + 1, what, source_name, source_date, source_url });
  }
}
