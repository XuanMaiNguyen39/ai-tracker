// The shapes agents submit. Code checks each record here before anything reaches the database.
// The pipeline adds the source, document, run and check date itself, so an agent cannot misstate them:
// any extra field is refused. Unknown values are left empty (null), never guessed.
import { z } from "zod";
import { LABELS, QUESTIONS } from "./scoring.ts";

export const TOPICS = ["enterprise_value", "models_agents", "customer_crm", "software_it", "data_cloud_cost", "trust_regulation", "skills_careers"] as const;
export const READERS = ["consultant", "engineer", "student"] as const;
export const EVIDENCE_KINDS = ["vendor_claim", "release", "survey", "platform_data", "company_result", "study", "filing", "law", "funding"] as const;
export { LABELS };

const text = (max: number) => z.string().trim().min(1).max(max);
const maybe = (max: number) => text(max).nullable();
const day = z.iso.date();
const words = (max: number) => text(max * 20).refine((value) => value.split(/\s+/).length <= max, `Use ${max} words or fewer`);

/** Extractor: one finding from one document. */
export const evidenceRecord = z.strictObject({
  finding: text(400),
  figure: maybe(40),
  unit: maybe(40),
  sample: maybe(200),
  period: maybe(100),
  supporting_passage: text(300), // word for word from the document
  published: day,
  kind: z.enum(EVIDENCE_KINDS),
  direction: z.enum(["supports", "contradicts"]),
  suggested_item: z.string().regex(/^ITEM-\d{4,}$/).nullable(),
});

/** Extractor: the draft listing readers see as "Not scored yet". */
export const listingRecord = z.strictObject({
  short_name: text(30),
  title: text(90),
  event_date: day,
  organisation: text(100),
  topic: z.enum(TOPICS),
  whats_new: words(60),
  action: text(300),
  action_reader: z.enum(READERS),
  start_up: z.boolean(),
  capability_marker: z.enum(["none", "incremental", "material", "breakthrough"]),
});

/** Extractor: a figure from a report. A publisher reporting on itself must say what the data covers and what it sells. */
export const reportFindingRecord = z
  .strictObject({
    figure: maybe(40),
    unit: maybe(40),
    finding: text(400),
    meaning: text(400),
    firm: text(100),
    published: day,
    sample: text(200), // its size, or "not stated"
    supporting_passage: text(300),
    about_itself: z.boolean(),
    data_covered: maybe(300),
    publisher_interest: maybe(300),
  })
  .refine((r) => !r.about_itself || (r.data_covered && r.publisher_interest), "Say what the data covers and what the publisher sells");

/** Scorer: five levels, each with a reason and the evidence it rests on. It never sees points, weights or labels. */
const level = z.strictObject({
  level: z.int().min(0).max(4),
  reason: text(300),
  evidence: z.array(z.string().regex(/^E-\d{4,}$/)).min(1),
  not_enough_evidence: z.boolean(),
}).refine((l) => !l.not_enough_evidence || l.level === 0, "Not enough evidence means level 0");
export const scoreRecord = z.strictObject(Object.fromEntries(QUESTIONS.map((q) => [q, level])) as Record<(typeof QUESTIONS)[number], typeof level>);

/** Scout: a report worth looking at. It has no field for a figure, because a search result is never evidence. */
export const leadRecord = z.strictObject({
  title: text(300),
  publisher: text(100),
  url: z.url({ protocol: /^https?$/ }),
  published: day.nullable(),
  topic: z.enum(TOPICS).nullable(),
  reason: text(300),
});

/** What the agent platform needs to describe a submit tool. */
export const asJsonSchema = (record: z.ZodType) => z.toJSONSchema(record);
