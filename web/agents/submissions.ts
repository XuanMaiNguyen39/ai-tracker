// What each agent may send back, and the checks code makes before anything is believed.
// An agent has no other way to answer. generated/tools.json is made from this file: npm run agents:tools
import { z } from "zod";
import { evidenceRecord, leadRecord, listingRecord, READERS, reportFindingRecord, scoreRecord, TOPICS } from "../src/lib/records.ts";
import { QUESTIONS } from "../src/lib/scoring.ts";

export const AGENTS = ["sorter", "extractor", "verifier", "scorer", "writer", "scout"] as const;
export type Agent = (typeof AGENTS)[number];

const text = (max: number) => z.string().trim().min(1).max(max);
const itemId = z.string().regex(/^ITEM-\d{4,}$/);
const answer = z.strictObject({ passes: z.boolean(), reason: text(300) });
const basis = z.array(z.string().regex(/^(ITEM|R)-\d{4,}$/));

export const SHAPES = {
  submit_sorting: z.strictObject({
    rows: z.array(z.strictObject({ id: text(20), keep: z.boolean(), topic: z.enum(TOPICS).nullable(), relevance: z.int().min(0).max(3), start_up: z.boolean(), reason: text(200) })).max(25),
  }),
  submit_document: z.strictObject({
    listing: listingRecord.nullable(),
    evidence: z.array(evidenceRecord).max(8),
    report_findings: z.array(reportFindingRecord).max(8),
    links: z.array(z.url({ protocol: /^https$/ })).max(3),
    nothing_useful: text(300).nullable(),
  }),
  submit_match: z.strictObject({
    item: itemId.nullable(),
    same_announcement: z.boolean(),
    reason: text(300),
    listing_problems: z.array(z.strictObject({ field: text(40), problem: text(300) })),
  }),
  submit_claims: z.strictObject({
    claims: z.array(z.strictObject({ sentence: z.int().min(1), verdict: z.enum(["supported", "not_supported"]), evidence: z.array(text(20)), reason: text(300) })),
  }),
  submit_quality: z.strictObject({ own_evidence: answer, stated_method: answer, right_to_know: answer, recent_and_open: answer, sample: text(200), publisher_interest: text(300) }),
  submit_terms: z.strictObject({ result: z.enum(["allowed", "unclear", "barred"]), clause: text(600).nullable(), reason: text(300) }),
  submit_score: scoreRecord,
  submit_topic: z.strictObject({
    items: z.array(z.strictObject({
      item: itemId, finding: text(300), headline: text(120), what_happened: text(800), why_it_matters: text(600),
      action_consultant: text(300), action_engineer: text(300), action_student: text(300),
    })),
    reading: z.strictObject({ nothing_new: z.boolean(), where_it_stands: text(800), missing_proof: text(500), basis }),
  }),
  submit_advice: z.strictObject({ advice: z.array(z.strictObject({ reader: z.enum(READERS), body: text(500), basis })).max(9) }),
  submit_ideas: z.strictObject({
    ideas: z.array(z.strictObject({
      kind: z.enum(["start_up", "product", "proposal"]), field: z.enum(["our_domain", "open_field"]), title: text(90), problem: text(400), who_pays: text(300),
      why_now: text(400), first_test: text(300), proves_it_wrong: text(300), basis,
    })).max(3),
  }),
  submit_skills: z.strictObject({ skills: z.array(z.strictObject({ topic: z.enum(TOPICS), name: text(80), what_was_found: text(400), first_step: text(300), basis })).max(7) }),
  submit_leads: z.strictObject({ leads: z.array(leadRecord).max(10) }),
};
export type Tool = keyof typeof SHAPES;
export type Sent<T extends Tool> = z.infer<(typeof SHAPES)[T]>;

const USES: Record<Tool, [Agent, string]> = {
  submit_sorting: ["sorter", "Send one row for every title in the task."],
  submit_document: ["extractor", "Send everything found in the document, or say why nothing in it is useful."],
  submit_match: ["verifier", "For a matching task: say which tracked item the new finding belongs to, and what is wrong with its draft listing."],
  submit_claims: ["verifier", "For a claims task: send one verdict for every numbered sentence."],
  submit_quality: ["verifier", "For a quality task: answer the four questions about a report."],
  submit_terms: ["verifier", "For a terms task: say whether the publisher's terms allow machine reading, with the clause."],
  submit_score: ["scorer", "Send a level, a reason and the evidence ids for each of the five questions."],
  submit_topic: ["writer", "For a topic task: send the texts for each item and the topic's reading."],
  submit_advice: ["writer", "For an advice task: send the advice for each reader."],
  submit_ideas: ["writer", "For an ideas task: send the ideas."],
  submit_skills: ["writer", "For a skills task: send the skills."],
  submit_leads: ["scout", "Send the reports worth looking at. An empty list is a good answer."],
};

/** The tools as the agent platform wants them, by agent. */
export const toolFile = () =>
  Object.fromEntries(AGENTS.map((agent) => [agent, (Object.keys(SHAPES) as Tool[]).filter((name) => USES[name][0] === agent).map((name) => {
    const { $schema, ...input_schema } = z.toJSONSchema(SHAPES[name]) as Record<string, unknown>;
    return { type: "custom", name, description: `${USES[name][1]} Code checks it and replies with any errors, which you can correct once.`, input_schema, permission_policy: { type: "always_allow" } };
  })]));

// The checks -----------------------------------------------------------------------------------------------------

/** Same words, whatever the spacing and the style of quotes and dashes. */
export const same = (words: string) => words.normalize("NFKC").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2010-\u2015]/g, "-").replace(/\s+/g, " ").trim();
const numbers = (words: string): string[] => same(words).replace(/(\d),(?=\d{3})/g, "$1").match(/\d+(?:\.\d+)?/g) ?? [];

/** The figure stands in the passage as a whole number, so 4 is not found inside 14 or 4.5. */
export function figureIn(figure: string, passage: string): boolean {
  const wanted = numbers(figure);
  return wanted.length ? wanted.every((n) => numbers(passage).includes(n)) : same(passage).toLowerCase().includes(same(figure).toLowerCase());
}

/** Digits a writer typed instead of using a reference. Years and approved names, such as a model's, are fine. */
export function typedDigits(body: string, names: string[]): string[] {
  let left = body.replace(/\{\{.*?\}\}/g, " ");
  for (const name of [...names].sort((a, b) => b.length - a.length)) if (name) left = left.split(name).join(" ");
  return (left.match(/[\w.,%$]*\d[\w.,%$]*/g) ?? []).filter((word) => !/^(19|20)\d\d[.,]?$/.test(word));
}

export type Checked<T> = { value: T | null; errors: string[] };

/** Checks the shape first. The second check only sees well-formed records. */
export function shaped<T extends Tool>(tool: T, input: unknown, rules: (value: Sent<T>) => string[] = () => []): Checked<Sent<T>> {
  const parsed = SHAPES[tool].safeParse(input);
  if (!parsed.success) return { value: null, errors: parsed.error.issues.slice(0, 12).map((i) => `${i.path.join(".") || "the record"}: ${i.message}`) };
  const value = parsed.data as Sent<T>;
  const errors = rules(value);
  return { value: errors.length ? null : value, errors };
}

export type Doc = { title: string; url: string; published: string | null; text: string };

/** Each record stands alone: a bad one is reported and left out, and the good ones are kept. */
export function checkDocument(input: unknown, doc: Doc, today: string, items: string[]): Checked<Sent<"submit_document">> {
  const given = (input ?? {}) as Record<string, unknown>;
  const errors: string[] = [];
  const whole = same(`${doc.title}\n${doc.text}`);
  const keep = <R>(name: string, value: unknown, shape: z.ZodType<R>, rules: (r: R) => string[]): R[] => {
    const parsed = shape.safeParse(value);
    const wrong = parsed.success ? rules(parsed.data) : parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`.trim());
    errors.push(...wrong.map((w) => `${name}: ${w}`));
    return parsed.success && !wrong.length ? [parsed.data] : [];
  };
  const list = (name: string): unknown[] => {
    if (Array.isArray(given[name])) return (given[name] as unknown[]).slice(0, 8);
    errors.push(`${name}: send a list, which may be empty`);
    return [];
  };
  const quoted = (r: { supporting_passage: string; figure: string | null; published: string }) => [
    ...(whole.includes(same(r.supporting_passage)) ? [] : ["supporting_passage is not in the document word for word"]),
    ...(r.figure && !figureIn(r.figure, r.supporting_passage) ? [`the figure ${r.figure} is not in the supporting passage`] : []),
    ...(r.published > today ? ["published is in the future"] : []),
    ...(doc.published && r.published !== doc.published ? [`published must be ${doc.published}, the document's date`] : []),
  ];
  const evidence = list("evidence").flatMap((r, i) => keep(`evidence ${i + 1}`, r, evidenceRecord, (e) => [...quoted(e), ...(e.suggested_item && !items.includes(e.suggested_item) ? [`${e.suggested_item} is not on the item list`] : [])]));
  const report_findings = list("report_findings").flatMap((r, i) => keep(`report finding ${i + 1}`, r, reportFindingRecord, quoted));
  const [listing = null] = given.listing == null ? [] : keep("listing", given.listing, listingRecord, (l) => [
    ...(l.event_date > today ? ["event_date is in the future"] : []),
    ...numbers(`${l.title} ${l.whats_new}`).filter((n) => !numbers(whole).includes(n)).map((n) => `the number ${n} is not in the document`),
  ]);
  const links = list("links").filter((l): l is string => {
    const fine = typeof l === "string" && URL.canParse(l) && l.startsWith("https://") && doc.text.includes(l);
    if (!fine) errors.push("links: only https links written in the document");
    return fine;
  }).slice(0, 3);
  const found = evidence.length + report_findings.length > 0;
  const nothing = typeof given.nothing_useful === "string" && given.nothing_useful.trim() ? given.nothing_useful.trim().slice(0, 300) : null;
  if (!errors.length) {
    if (found === Boolean(nothing)) errors.push(found ? "nothing_useful must be null when something was found" : "nothing was found, so say why in nothing_useful");
    if (evidence.length && !listing) errors.push("evidence needs a draft listing");
    if (!evidence.length && listing) errors.push("a listing needs at least one evidence record");
  }
  const usable = evidence.length ? listing !== null : report_findings.length > 0 || (nothing !== null && !errors.length);
  return { value: usable ? { listing: evidence.length ? listing : null, evidence, report_findings, links, nothing_useful: found ? null : nothing } : null, errors };
}

const once = (wanted: string[], got: string[], what: string) => [
  ...wanted.filter((id) => !got.includes(id)).map((id) => `${what} ${id} is missing`),
  ...got.filter((id, i) => !wanted.includes(id) || got.indexOf(id) !== i).map((id) => `${what} ${id} was not asked for, or came twice`),
];

export const checkSorting = (input: unknown, ids: string[]) =>
  shaped("submit_sorting", input, ({ rows }) => [...once(ids, rows.map((r) => r.id), "row"), ...rows.filter((r) => r.keep && !r.topic).map((r) => `row ${r.id}: a kept title needs a topic`)]);

export const checkMatch = (input: unknown, items: string[]) =>
  shaped("submit_match", input, (m) => [...(m.item && !items.includes(m.item) ? [`${m.item} is not on the item list`] : []), ...(m.same_announcement && !m.item ? ["same_announcement needs an item"] : [])]);

export const checkClaims = (input: unknown, sentences: number, evidence: string[]) =>
  shaped("submit_claims", input, ({ claims }) => [
    ...once(Array.from({ length: sentences }, (_, i) => String(i + 1)), claims.map((c) => String(c.sentence)), "sentence"),
    ...claims.flatMap((c) => c.evidence.filter((id) => !evidence.includes(id)).map((id) => `sentence ${c.sentence}: ${id} was not given`)),
    ...claims.filter((c) => c.verdict === "supported" && !c.evidence.length).map((c) => `sentence ${c.sentence}: name the evidence that supports it`),
  ]);

/** "Allowed" stands only on words that are really on the page. */
export const checkTerms = (input: unknown, page: string) =>
  shaped("submit_terms", input, (t) => [
    ...(t.result !== "unclear" && !t.clause ? [`${t.result} needs the clause it rests on`] : []),
    ...(t.clause && !same(page).includes(same(t.clause)) ? ["the clause is not on the page word for word"] : []),
  ]);

export const checkScore = (input: unknown, evidence: string[]) =>
  shaped("submit_score", input, (s) => QUESTIONS.flatMap((q) => s[q].evidence.filter((id) => !evidence.includes(id)).map((id) => `${q}: ${id} was not given`)));

/** What a writer may point at: figures by reference, and the items and findings of the issue. */
export type Material = { items: string[]; findings: string[]; figures: string[]; names: string[] };

function checkWords(words: Record<string, unknown>, at: string, m: Material): string[] {
  return Object.entries(words).flatMap(([field, body]): string[] => {
    if (typeof body !== "string" || field === "item") return [];
    const unknown = (body.match(/\{\{.*?\}\}/g) ?? []).filter((r) => !m.figures.includes(r));
    const typed: string[] = typedDigits(body, m.names);
    return [...unknown.map((r) => `${at}${field}: ${r} is not a figure you were given`), ...(typed.length ? [`${at}${field}: replace ${typed.join(", ")} with a figure reference, or leave it out`] : [])];
  });
}
const checkBasis = (ids: string[], needed: number, at: string, m: Material) => [
  ...ids.filter((id) => !m.items.includes(id) && !m.findings.includes(id)).map((id) => `${at}basis: ${id} was not given`),
  ...(new Set(ids).size < needed ? [`${at}basis: name at least ${needed} different items or findings`] : []),
];

export const checkTopic = (input: unknown, items: string[], m: Material) =>
  shaped("submit_topic", input, (t) => [
    ...once(items, t.items.map((i) => i.item), "item"),
    ...t.items.flatMap((i) => checkWords(i, `${i.item} `, m)),
    ...checkWords(t.reading, "reading ", m), ...checkBasis(t.reading.basis, t.reading.nothing_new ? 0 : 1, "reading ", m),
  ]);
const checkList = <T extends "submit_advice" | "submit_ideas" | "submit_skills">(tool: T, field: string, needed: number) => (input: unknown, m: Material) =>
  shaped(tool, input, (sent) => ((sent as unknown as Record<string, { basis: string[] }[]>)[field] ?? []).flatMap((row, i) => [...checkWords(row, `${i + 1} `, m), ...checkBasis(row.basis, needed, `${i + 1} `, m)]));
export const checkAdvice = checkList("submit_advice", "advice", 2);
export const checkIdeas = checkList("submit_ideas", "ideas", 1);
export const checkSkills = checkList("submit_skills", "skills", 1);

export const checkLeads = (input: unknown, refused: (host: string) => boolean, today: string) =>
  shaped("submit_leads", input, ({ leads }) => leads.flatMap((l, i) => [
    ...(refused(new URL(l.url).hostname) ? [`lead ${i + 1}: this site is not to be suggested`] : []),
    ...(l.published && l.published > today ? [`lead ${i + 1}: published is in the future`] : []),
  ]));
