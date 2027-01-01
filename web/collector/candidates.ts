// Picks the best finds of the company search. Ordinary code only: no agent, no cost.
// Match the themes' phrases, merge reports of one event, then rank. The rule is version 1, added on 1 January 2027.
import { COMPANIES } from "./companies.ts";

/** Search phrases for each theme, by its short name. The owner approved them with the themes. Plurals, capitals and hyphens make no difference. */
export const PHRASES: Record<string, string[]> = {
  "Everyday AI use": ["AI adoption", "artificial intelligence adoption", "enterprise AI", "workplace AI"],
  "Agent workflows": ["agentic AI", "agentic workflow", "agentic automation", "agent orchestration", "AI agent workflow"],
  "Wider returns": ["AI ROI", "return on AI", "AI productivity", "AI business value", "value from AI"],
  "Agent-built software": ["AI coding agent", "agentic coding", "AI code review", "AI-generated code", "agentic software engineering", "AI-assisted development"],
  "AI customer work": ["AI customer service", "AI customer support", "AI contact center", "AI sales agent", "CRM agent", "customer service chatbot"],
  "Services rebuilt": ["legal AI", "AI in auditing", "AI in consulting", "AI in professional services", "AI consulting firm", "AI consultancy"],
  "Open models": ["open-weight model", "open-weight LLM", "open-source LLM", "open-source large language model", "self-hosted LLM", "local LLM inference"],
  "AI build-out": ["AI data center", "AI infrastructure investment", "AI capital expenditure", "LLM inference cost", "LLM cost optimization"],
  "Governance and trust": ["AI governance", "EU AI Act", "AI risk management", "trust in AI"],
  "Jobs and skills": ["human-AI collaboration", "AI upskilling", "AI reskilling", "AI job displacement", "AI skills gap", "AI and employment"],
  "Keeping AI secure": ["AI agent security", "prompt injection", "LLM guardrails", "AI security", "LLM security"],
};
const escape = (words: string) => words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PATTERNS = Object.entries(PHRASES).map(([theme, list]) => [theme, new RegExp(`\\b(?:${list.map((p) => escape(p).replace(/[ -]/g, "[\\s-]+")).join("|")})s?\\b`, "gi")] as const);

/** How often each theme's phrases appear. */
export function themesIn(text: string): Map<string, number> {
  const british = text.replace(/\bcentre(s?)\b/gi, "center$1").replace(/\boptimisation\b/gi, "optimization");
  return new Map(PATTERNS.flatMap(([theme, pattern]) => { const n = british.match(pattern)?.length ?? 0; return n ? [[theme, n] as const] : []; }));
}

const NAMES = COMPANIES.map((c) => [c.name, new RegExp(`(?<![\\p{L}\\p{N}])(?:${(c.words ?? [c.name]).map(escape).join("|")})(?![\\p{L}\\p{N}])`, "u")] as const);
/** Companies a headline names, spelled with their capitals. */
export const companiesIn = (title: string): string[] => NAMES.filter(([, pattern]) => pattern.test(title)).map(([name]) => name);

/** The sources of the company search, and whose news each one carries. Filings say it in the title. */
const OWN_SITE: Record<string, string> = { accenture: "Accenture", samsung: "Samsung Electronics", "hugging-face": "Hugging Face" };
export const isCompanySource = (source: string) => source === "sec-edgar" || source in OWN_SITE;
/** Reading places the company search has each month, and the most one company may take. */
export const PLACES = 55, EACH = 2;

export type Find = { id: number; source: string; title: string; published: string | null; text: string };
export type Candidate = { id: number; company: string; themes: string[]; sources: number; strength: number; also: number[] };

export const companyOf = (f: Pick<Find, "source" | "title">) => OWN_SITE[f.source] ?? (f.source === "sec-edgar" ? f.title.split(", form ")[0]! : companiesIn(f.title)[0] ?? null);

const DULL = new Set("a an and are as at by for from has in into is its it new of on or the their to with will announces announced reports reported results form filed quarter fiscal".split(" "));
const words = (title: string) => new Set(title.toLowerCase().replace(/^.*?, form \S+ filed [\d-]+:?/, "").match(/[\p{L}\p{N}]{2,}/gu)?.filter((w) => !DULL.has(w) && !/^20\d\d$/.test(w)) ?? []);
const days = (a: string | null, b: string | null) => (a && b ? Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000 : 99);
/** One event: the same company, within three days, with half of the shorter title's words in common. */
function sameEvent(a: Find, b: Find): boolean {
  if (days(a.published, b.published) > 3) return false;
  const [x, y] = [words(a.title), words(b.title)];
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared >= 3 && shared * 2 >= Math.min(x.size, y.size);
}

/**
 * The company search's list, best first. "others" are headlines and posts from elsewhere, which raise an event's count of separate sources but take no place.
 * "short" are the themes with too little evidence. Events without an approved phrase come last, because most mention AI only in passing.
 */
export function rank(finds: Find[], others: Find[] = [], short: string[] = []): { all: Candidate[]; chosen: Candidate[] } {
  const groups: { lead: Find; company: string; members: Find[] }[] = [];
  // The longest text leads, so a full announcement stands for its own headline.
  for (const f of [...finds].filter((f) => f.text && companyOf(f)).sort((a, b) => b.text.length - a.text.length || a.id - b.id)) {
    const company = companyOf(f)!;
    const group = groups.find((g) => g.company === company && sameEvent(g.lead, f));
    if (group) group.members.push(f); else groups.push({ lead: f, company, members: [f] });
  }
  const all = groups.map(({ lead, company, members }): Candidate => {
    const told = others.filter((o) => companiesIn(o.title).includes(company) && sameEvent(lead, o));
    const found = themesIn(`${lead.title}\n${lead.text}`);
    return { id: lead.id, company, themes: [...found.keys()], sources: new Set([...members, ...told].map((f) => f.source)).size, strength: [...found.values()].reduce((a, b) => a + b, 0), also: members.slice(1).map((m) => m.id) };
  }).sort((a, b) => Number(b.themes.length > 0) - Number(a.themes.length > 0) || b.sources - a.sources
    || Number(b.themes.some((t) => short.includes(t))) - Number(a.themes.some((t) => short.includes(t))) || b.strength - a.strength || b.id - a.id);
  const taken = new Map<string, number>();
  const chosen = all.filter((c) => { const n = taken.get(c.company) ?? 0; if (!c.themes.length || n >= EACH) return false; taken.set(c.company, n + 1); return true; });
  return { all, chosen };
}
