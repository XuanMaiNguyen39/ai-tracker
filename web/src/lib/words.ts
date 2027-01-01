// Turns stored values into what a reader sees. No page formats a date, figure or label itself.
import type { Label } from "./scoring.ts";
import type { TOPICS, READERS } from "./records.ts";

export type Topic = (typeof TOPICS)[number];
export type Reader = (typeof READERS)[number];

export const TOPIC_NAMES: Record<Topic, string> = {
  models_agents: "Models and agents",
  customer_crm: "Customer transformation",
  software_it: "Software and IT delivery",
  data_cloud_cost: "Data, cloud and AI cost",
  trust_regulation: "Trust, security and regulation",
  enterprise_value: "Enterprise AI value",
  skills_careers: "Skills and careers",
};
/** The order topics appear in on the dashboard. */
export const TOPIC_ORDER = Object.keys(TOPIC_NAMES) as Topic[];

export const READER_WORDS: Record<Reader, { one: string; many: string; question: string; lead: string; more: string }> = {
  consultant: { one: "Consultant", many: "consultants", question: "What do I tell a client?", lead: "Tell a client.", more: "Get the client points" },
  engineer: { one: "Engineer", many: "engineers", question: "What can I build now?", lead: "Build next.", more: "See what to build" },
  student: { one: "Student", many: "students", question: "What should I learn?", lead: "Learn now.", more: "See the skills" },
};

const format = (day: string, parts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...parts, timeZone: "UTC" }).format(new Date(day.slice(0, 10) + "T00:00:00Z"));
export const fullDate = (day: string) => format(day, { day: "numeric", month: "long", year: "numeric" });
export const monthYear = (day: string) => format(day, { month: "long", year: "numeric" });
export const monthName = (day: string) => format(day, { month: "long" });
export const shortMonth = (day: string) => format(day, { month: "short" });

/** The first day of the month some months before or after. */
export function addMonths(month: string, count: number): string {
  const date = new Date(month.slice(0, 7) + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + count);
  return date.toISOString().slice(0, 10);
}

/** "14" and "percent" become 14%; "60" and "million dollars" become $60 million. */
export function figureText(figure: string, unit: string | null): string {
  if (!unit) return figure;
  if (unit === "percent") return `${figure}%`;
  const money = unit.match(/^(.*?) ?dollars$/);
  if (money) return `$${figure}${money[1] ? ` ${money[1]}` : ""}`;
  return `${figure} ${unit}`;
}

export type Figure = { text: string; url: string | null; source: string };
export type Figures = Record<string, Figure>;

/** Splits a text at its figure references, such as {{evidence:E-0142.figure}}. */
export function parts(text: string, figures: Figures): (string | Figure)[] {
  return text.split(/(\{\{(?:evidence|report):[A-Z]+-\d+\.figure\}\})/).filter(Boolean).map((part) => {
    const id = part.match(/^\{\{\w+:([A-Z]+-\d+)\.figure\}\}$/)?.[1];
    return id ? (figures[id] ?? { text: "[figure missing]", url: null, source: "" }) : part;
  });
}
export const plain = (text: string, figures: Figures) => parts(text, figures).map((part) => (typeof part === "string" ? part : part.text)).join("");

export const list = (words: string[], last = "and") => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} ${last} ${words.at(-1)}`);
const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
export const count = (n: number) => NUMBERS[n] ?? String(n);

export const isLabel = (value: unknown): value is Label => value === "Gold" || value === "Promising" || value === "Watch" || value === "Unproven";
/** 31 Dec 2026, for places with little room. */
export const shortDate = (d: string) => fullDate(d).replace(/ ([A-Z][a-z]{2})[a-z]* /, " $1 ");
