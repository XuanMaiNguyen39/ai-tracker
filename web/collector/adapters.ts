// One small reader for each kind of source. Each returns documents in the same shape.
import { ADDRESSES } from "./register.ts";
import { COMPANIES } from "./companies.ts";
import type { Source } from "./policy.ts";
import { Refused } from "./request.ts";
import { aiParagraphs, csvRows, feedEntries, isAboutAi, plain, robotsAllow, toDay } from "./text.ts";

export type Found = { title: string; url: string; published: string | null; text: string };
export type Job = {
  source: Pick<Source, "id">;
  /** First and last day of the period, such as 2026-12-01 and 2026-12-31. */
  from: string;
  to: string;
  /** Asks the gate, then fetches. */
  get: (address: string) => Promise<string>;
  /** Says what was missed, when most of the source was still read. */
  note?: (words: string) => void;
};

const within = (day: string | null, { from, to }: Job) => day !== null && day >= from && day <= to;
const clip = (text: string, most = 60_000) => text.slice(0, most);
const addresses = (job: Job) => ADDRESSES[job.source.id] ?? [];

async function feed(job: Job): Promise<Found[]> {
  const all: Found[] = [];
  for (const address of addresses(job)) all.push(...feedEntries(await job.get(address)));
  return all.filter((entry) => within(entry.published, job) && isAboutAi(`${entry.title}\n${entry.text}`)).map((entry) => ({ ...entry, text: clip(entry.text) }));
}

/** For publishers that allow a headline and a link, and nothing more. */
const headlines = async (job: Job) => (await feed(job)).map((entry) => ({ ...entry, text: "" }));

/** Google asks programs to follow robots.txt, so it is read before the feed every time. */
async function feedAfterRobots(job: Job): Promise<Found[]> {
  const [robots = "", ...feeds] = addresses(job);
  const rules = await job.get(robots);
  for (const address of feeds) if (!robotsAllow(rules, new URL(address).pathname)) throw new Error("Its robots.txt no longer allows this feed to be read");
  return feed({ ...job, get: async (address) => (address === robots ? "<rss></rss>" : job.get(address)) });
}

/** arXiv: titles and abstracts only, on the business use of AI. */
async function arxiv(job: Job): Promise<Found[]> {
  const about = ["enterprise", "productivity", "\"field experiment\"", "\"customer service\"", "workforce", "\"software engineering\""].map((words) => `abs:${words}`).join(" OR ");
  const dates = `[${job.from.replaceAll("-", "")}0000 TO ${job.to.replaceAll("-", "")}2359]`;
  const query = new URLSearchParams({ search_query: `(cat:cs.AI OR cat:cs.CL OR cat:cs.SE OR cat:cs.HC OR cat:econ.GN) AND (${about}) AND abs:"language model" AND submittedDate:${dates}`, sortBy: "relevance", max_results: "40" });
  const entries = feedEntries(await job.get(`https://export.arxiv.org/api/query?${query}`));
  return entries.filter((entry) => within(entry.published, job)).map((entry) => ({ ...entry, url: entry.url.replace(/^http:/, "https:") }));
}

export const FILERS: Record<string, string> = Object.fromEntries(COMPANIES.flatMap((c) => (c.sec ? [[c.name, c.sec]] : [])));

// Companies outside the US send other forms: 20-F and 40-F for the year, and 6-K for news.
const YEARLY = ["10-K", "10-Q", "20-F", "40-F"], NEWS = ["8-K", "6-K"];
/** Warnings that every company repeats say nothing new. */
const WARNING = /forward-looking|safe harbor|could cause actual results|risks and uncertainties/i;
const aboutAi = (html: string) => aiParagraphs(plain(html).split("\n").filter((p) => !WARNING.test(p)).join("\n"));
const headline = (html: string) => plain(html).split("\n").map((l) => l.trim()).find((l) => l.length >= 25 && l.length <= 200 && !/exhibit|^ex-\d|for immediate|contact|investor relations|media relations|@|https?:|press release|^\W*\d/i.test(l) && /[a-z]/.test(l));

/** A news filing is often a cover sheet, with the announcement attached as exhibit 99. The full file holds both. */
function newsParts(file: string): { cover: string; exhibits: string[] } {
  // A picture or PDF travels inside the file as scrambled letters, which nobody can read.
  const parts = [...file.matchAll(/<DOCUMENT>\s*<TYPE>([^\s<]+)[\s\S]*?<TEXT>([\s\S]*?)<\/TEXT>/gi)].map(([, type = "", text = ""]) => ({ type: type.toUpperCase(), text })).filter((p) => !/^\s*(?:<PDF>\s*)?begin \d{3} /i.test(p.text));
  return { cover: parts.find((p) => NEWS.includes(p.type.replace("/A", "")))?.text ?? "", exhibits: parts.filter((p) => p.type.startsWith("EX-99")).map((p) => p.text) };
}

/** SEC: yearly, quarterly and news filings of the companies on the list, cut down to the paragraphs about AI. */
async function sec(job: Job): Promise<Found[]> {
  const found: Found[] = [], missed = new Set<string>();
  for (const [company, number] of Object.entries(FILERS)) {
    try {
      const { filings } = JSON.parse(await job.get(`https://data.sec.gov/submissions/CIK${number}.json`));
      const list = filings.recent as Record<"form" | "filingDate" | "accessionNumber" | "primaryDocument", string[]>;
      for (const [i, form] of list.form.entries()) {
        const day = list.filingDate[i] ?? null;
        if (![...YEARLY, ...NEWS].includes(form) || !within(day, job) || !list.primaryDocument[i]) continue;
        const at = `https://www.sec.gov/Archives/edgar/data/${Number(number)}/${list.accessionNumber[i]!.replaceAll("-", "")}`;
        const url = `${at}/${list.primaryDocument[i]}`;
        try {
          let title = `${company}, form ${form} filed ${day}`, text = "";
          if (NEWS.includes(form)) {
            const { cover, exhibits } = newsParts(await job.get(`${at}/${list.accessionNumber[i]}.txt`));
            text = clip([cover, ...exhibits].map(aboutAi).filter(Boolean).join("\n"));
            const says = exhibits.map(headline).find(Boolean);
            if (says) title += `: ${says}`;
          } else text = aboutAi(await job.get(url));
          if (text) found.push({ title, url, published: day, text });
        } catch (error) {
          if (error instanceof Refused) throw error;
          missed.add(company);
        }
      }
    } catch (error) {
      if (error instanceof Refused) throw error;
      missed.add(company);
    }
  }
  if (missed.size * 2 > Object.keys(FILERS).length) throw new Error("More than half the companies could not be read");
  if (missed.size) job.note?.(`Not fully read: ${[...missed].join(", ")}`);
  return found;
}

/** Headlines first, then the page of each one about AI. The site's rules for programs are read every time and followed. */
async function newsroom(job: Job, list: (get: Job["get"]) => Promise<{ title: string; url: string; published: string | null }[]>): Promise<Found[]> {
  const rules = await job.get(addresses(job)[0]!);
  const allowed = (address: string) => robotsAllow(rules, new URL(address).pathname);
  const found: Found[] = [];
  let missed = 0;
  for (const entry of (await list(async (address) => { if (!allowed(address)) throw new Error("Its robots.txt no longer allows this list to be read"); return job.get(address); })).filter((e) => within(e.published, job) && isAboutAi(e.title) && allowed(e.url)).slice(0, 40)) {
    try {
      const page = await onePage(job.get, entry.url);
      found.push({ ...page, title: page.title === entry.url ? entry.title : page.title, published: page.published && within(page.published, job) ? page.published : entry.published });
    } catch (error) {
      if (error instanceof Refused) throw error;
      missed++;
    }
  }
  if (missed) job.note?.(`${missed} pages could not be read`);
  return found;
}
const huggingFace = (job: Job) => newsroom(job, async (get) => feedEntries(await get(addresses(job)[1]!)).filter((e) => e.url.startsWith("https://huggingface.co/blog/")));
/** Accenture's list page is drawn by a script, so its site map is used: every release, with the day it last changed. The address spells out the headline. */
const accenture = (job: Job) => newsroom(job, async (get) => [...(await get(addresses(job)[1]!)).matchAll(/<loc>(https:\/\/newsroom\.accenture\.com\/(?:news|blogs)\/(20\d\d)\/([\w-]+))<\/loc>\s*<lastmod>([\d-]{10})/g)]
  .filter(([, , year]) => year === job.from.slice(0, 4))
  .map(([, url = "", , slug = "", day = ""]) => ({ url, published: day, title: slug.replace(/-/g, " ").replace(/\b(ai|genai|llm)\b/g, (w) => w.toUpperCase()) })));

const column = (row: Record<string, string>, ...names: string[]) => {
  const name = Object.keys(row).find((key) => names.includes(key.toLowerCase()));
  if (!name) throw new Error(`The data file has changed: there is no "${names[0]}" column`);
  return name;
};

/** Epoch AI: one document that lists the models released in the period. */
async function epoch(job: Job): Promise<Found[]> {
  const rows = csvRows(await job.get(addresses(job)[0]!));
  if (!rows[0]) throw new Error("The data file is empty");
  const [model, maker, day] = [column(rows[0], "model"), column(rows[0], "organization"), column(rows[0], "publication date")];
  const released = rows.filter((row) => within(toDay(row[day]!), job)).sort((a, b) => a[day]!.localeCompare(b[day]!));
  if (!released.length) return [];
  const last = toDay(released.at(-1)![day]!)!;
  const lines = released.map((row) => `${row[model]} was released by ${row[maker] || "an unnamed organisation"} on ${toDay(row[day]!)}.`);
  return [{ title: `AI models released, ${job.from} to ${job.to}`, url: "https://epoch.ai/data/ai-models", published: last, text: [`Epoch AI lists ${released.length} models released from ${job.from} to ${job.to}.`, ...lines].join("\n") }];
}

/** Indeed Hiring Lab: the share of job adverts that mention AI, at the end of each of the last 13 months. */
async function hiringLab(job: Job): Promise<Found[]> {
  const rows = csvRows(await job.get(addresses(job)[0]!));
  if (!rows[0]) throw new Error("The data file is empty");
  const day = column(rows[0], "date");
  const place = Object.keys(rows[0]).find((key) => /country/i.test(key));
  const measures = Object.keys(rows[0]).filter((key) => key !== day && key !== place && rows.some((row) => row[key] !== "" && Number.isFinite(Number(row[key]))));
  const latest = new Map<string, Record<string, string>>();
  for (const row of rows) {
    const when = toDay(row[day]!);
    if (!when || when > job.to) continue;
    const key = `${place ? row[place] : ""}|${when.slice(0, 7)}`;
    if (!latest.has(key) || toDay(latest.get(key)![day]!)! < when) latest.set(key, row);
  }
  // The file runs about a month behind, so last month's reading is this month's news. The same readings are never saved twice.
  const newest = [...latest.values()].map((row) => toDay(row[day]!)!).sort().at(-1);
  const monthBefore = new Date(Date.UTC(Number(job.from.slice(0, 4)), Number(job.from.slice(5, 7)) - 2, 1)).toISOString().slice(0, 10);
  if (!newest || newest < monthBefore) return [];
  const start = `${Number(newest.slice(0, 4)) - 1}${newest.slice(4, 7)}`;
  const kept = [...latest].filter(([key]) => key.split("|")[1]! >= start).sort(([a], [b]) => a.localeCompare(b)).map(([, row]) => row);
  const lines = kept.map((row) => `${place ? `${row[place]}, ` : ""}${toDay(row[day]!)}: ${measures.map((m) => `${m} ${row[m]}`).join("; ")}.`);
  return [{ title: `AI in job adverts, to ${newest}`, url: "https://github.com/hiring-lab/ai-tracker", published: newest, text: clip(["Indeed Hiring Lab, last reading of each month.", ...lines].join("\n")) }];
}

/** Hacker News: headline, link, date and points. The pages it links to are never opened. */
async function hackerNews(job: Job): Promise<Found[]> {
  const ids = JSON.parse(await job.get(addresses(job)[0]!)) as number[];
  const found: Found[] = [];
  for (const id of ids.slice(0, 100)) {
    if (!Number.isInteger(id)) continue;
    const story = JSON.parse(await job.get(`https://hacker-news.firebaseio.com/v0/item/${id}.json`));
    if (!story?.title || story.type !== "story" || !story.time) continue;
    const published = new Date(story.time * 1000).toISOString().slice(0, 10);
    if (within(published, job) && isAboutAi(story.title)) found.push({ title: `${plain(story.title)} (${Number(story.score) || 0} points)`, url: `https://news.ycombinator.com/item?id=${id}`, published, text: "" });
  }
  return found;
}

/** Public pages the owner picked, one at a time. */
async function pages(job: Job): Promise<Found[]> {
  const found: Found[] = [];
  for (const address of addresses(job)) found.push(await onePage(job.get, address));
  return found;
}
export async function onePage(get: Job["get"], address: string): Promise<Found> {
  const html = await get(address);
  const meta = (name: string) => html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']+)`, "i"))?.[1];
  const title = plain(meta("og:title") ?? html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "") || address;
  const day = meta("article:published_time") ?? html.match(/"datePublished"\s*:\s*"([^"]+)"/)?.[1];
  return { title, url: address, published: day ? toDay(day) : null, text: clip(plain(html.match(/<(main|article)\b[\s\S]*<\/\1>/i)?.[0] ?? html)) };
}

export const ADAPTERS: Record<string, (job: Job) => Promise<Found[]>> = {
  feed, headlines, "feed-after-robots": feedAfterRobots, arxiv, sec, epoch, "hiring-lab": hiringLab, "hacker-news": hackerNews, pages, "hugging-face": huggingFace, accenture,
};
