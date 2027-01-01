// The wider company search: names, phrases, merging, ranking, and the new ways of reading.
import assert from "node:assert/strict";
import test from "node:test";
import { ADAPTERS, FILERS, type Job } from "../collector/adapters.ts";
import { companiesIn, EACH, PHRASES, rank, themesIn, type Find } from "../collector/candidates.ts";
import { COMPANIES } from "../collector/companies.ts";
import { Refused } from "../collector/request.ts";
import { TERMS } from "../collector/terms.ts";

const long = (words: string) => `${words} `.repeat(4);
const job = (id: string, pages: Record<string, string | Error>, more: Partial<Job> = {}): Job => ({
  source: { id, allowed_hosts: [] } as unknown as Job["source"], from: "2026-12-01", to: "2026-12-31",
  get: async (address) => { const page = pages[address]; if (page instanceof Error) throw page; if (page === undefined) throw new Error(`not expected: ${address}`); return page; }, ...more,
});

test("the list holds 218 companies once each, and never Gartner's filings", () => {
  assert.equal(new Set(COMPANIES.map((c) => c.name)).size, 218);
  assert.equal(Object.keys(FILERS).length, 109);
  assert.ok(!FILERS.Gartner);
  assert.ok(Object.values(FILERS).every((n) => /^\d{10}$/.test(n)));
  assert.equal(new Set(Object.values(FILERS)).size, 109);
});

test("a name counts only as a whole word with its capitals", () => {
  assert.deepEqual(companiesIn("Google and Palantir sign a deal"), ["Alphabet (Google)", "Palantir"]);
  assert.deepEqual(companiesIn("How to target a sierra, an arm and a shell"), []);
  assert.deepEqual(companiesIn("Metadata for Intelligent systems"), []);
});

test("phrases match with capitals, plurals, hyphens and British spelling", () => {
  assert.equal(Object.keys(PHRASES).length, 11);
  assert.deepEqual([...themesIn("New AI data centres, Agentic Workflows and open weight models").keys()], ["Agent workflows", "Open models", "AI build-out"]);
  assert.equal(themesIn("We use AI and agents").size, 0);
});

const find = (id: number, source: string, title: string, text: string, published = "2026-12-10"): Find => ({ id, source, title, text, published });

test("one event is one candidate, more sources come first, and no company takes more than two places", () => {
  const { all, chosen } = rank([
    find(1, "sec-edgar", "Dell, form 8-K filed 2026-12-10: Dell opens large factory in Texas", "AI data center"),
    find(2, "sec-edgar", "Dell, form 8-K filed 2026-12-11: Dell opens large factory in Texas today", "AI data center and much more text", "2026-12-11"),
    find(3, "sec-edgar", "Dell, form 10-Q filed 2026-12-20", "AI governance", "2026-12-20"),
    find(4, "sec-edgar", "Dell, form 8-K filed 2026-12-28: Another plan about chips", "AI governance", "2026-12-28"),
    find(5, "samsung", "Samsung shows a new television", "It has AI in it"),
    find(6, "samsung", "Samsung buys a cooling firm", "agentic AI agentic AI agentic AI"),
  ], [find(9, "techcrunch", "Dell opens a large factory in Texas", "")]);
  assert.equal(all.length, 5);
  assert.deepEqual([all[0]!.id, all[0]!.also, all[0]!.sources], [2, [1], 2]);
  assert.equal(chosen.filter((c) => c.company === "Dell").length, EACH);
  assert.ok(!chosen.some((c) => c.id === 5), "no approved phrase, no place");
  assert.ok(chosen.some((c) => c.id === 6));
});

test("a theme short of evidence goes first when sources are equal", () => {
  const finds = [find(1, "sec-edgar", "Dell, form 10-Q filed 2026-12-10", "agentic AI agentic AI"), find(2, "sec-edgar", "Oracle, form 10-Q filed 2026-12-10", "AI governance")];
  assert.equal(rank(finds).chosen[0]!.id, 1);
  assert.equal(rank(finds, [], ["Governance and trust"]).chosen[0]!.id, 2);
});

test("a news filing is read with its announcement, without scrambled files, and one broken company is named", async () => {
  const none = JSON.stringify({ filings: { recent: { form: [], filingDate: [], accessionNumber: [], primaryDocument: [] } } });
  const pages: Record<string, string | Error> = Object.fromEntries(Object.values(FILERS).map((n) => [`https://data.sec.gov/submissions/CIK${n}.json`, none]));
  pages[`https://data.sec.gov/submissions/CIK${FILERS.Shell}.json`] = JSON.stringify({ filings: { recent: { form: ["6-K", "4"], filingDate: ["2026-12-03", "2026-12-03"], accessionNumber: ["0001-26-1", "0001-26-2"], primaryDocument: ["a.htm", "b.htm"] } } });
  pages[`https://data.sec.gov/submissions/CIK${FILERS.Oracle}.json`] = new Error("down");
  pages[`https://www.sec.gov/Archives/edgar/data/${Number(FILERS.Shell)}/0001261/0001-26-1.txt`] = `<DOCUMENT>\n<TYPE>6-K\n<TEXT><p>Cover</p></TEXT>\n</DOCUMENT><DOCUMENT>\n<TYPE>EX-99.1\n<TEXT><p>Investor Relations and Media Relations</p><p>Shell uses AI to plan repairs at sea</p><p>${long("The AI system found faults.")}</p><p>${long("Forward-looking statements about AI may be wrong.")}</p></TEXT>\n</DOCUMENT><DOCUMENT>\n<TYPE>EX-99.2\n<TEXT>\n<PDF>\nbegin 644 x.pdf\n${long("M AI )_X(&8 AI")}</TEXT>\n</DOCUMENT>`;
  const notes: string[] = [];
  const found = await ADAPTERS["sec"]!(job("sec-edgar", pages, { note: (w) => notes.push(w) }));
  assert.equal(found.length, 1);
  assert.equal(found[0]!.title, "Shell, form 6-K filed 2026-12-03: Shell uses AI to plan repairs at sea");
  assert.match(found[0]!.text, /found faults/);
  assert.doesNotMatch(found[0]!.text, /may be wrong|644|&8/);
  assert.deepEqual(notes, ["Not fully read: Oracle"]);
  pages[`https://data.sec.gov/submissions/CIK${FILERS.Oracle}.json`] = new Refused("no");
  await assert.rejects(ADAPTERS["sec"]!(job("sec-edgar", pages)), Refused);
});

test("a newsroom's own rules for programs are followed, and only its pages about AI are opened", async () => {
  const robots = "https://newsroom.accenture.com/robots.txt", map = "https://newsroom.accenture.com/sitemap.xml", at = "https://newsroom.accenture.com/news/2026/";
  const entry = (slug: string, day = "2026-12-05") => `<url><loc>${at}${slug}</loc><lastmod>${day}</lastmod></url>`;
  const pages = { [robots]: "User-agent: *\nDisallow: /archive", [map]: entry("firm-opens-ai-studio") + entry("firm-names-new-leader") + entry("old-ai-news", "2026-11-05"), [`${at}firm-opens-ai-studio`]: "<html><title>Firm opens AI studio</title><article>It uses agentic AI.</article></html>" };
  const found = await ADAPTERS.accenture!(job("accenture", pages));
  assert.deepEqual(found.map((f) => [f.title, f.published]), [["Firm opens AI studio", "2026-12-05"]]);
  await assert.rejects(ADAPTERS.accenture!(job("accenture", { ...pages, [robots]: "User-agent: *\nDisallow: /" })), /no longer allows/);
});

test("each new site has its terms on record", () => {
  for (const id of ["accenture", "samsung", "hugging-face", "capgemini", "kearney", "oliver-wyman"]) assert.ok(JSON.stringify(TERMS).includes(`"${id}"`), id);
});
