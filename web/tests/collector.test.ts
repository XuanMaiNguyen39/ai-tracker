// Tests the policy gate and the collector with made-up pages. Nothing here goes online: every request reaches a fake internet.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { FILERS } from "../collector/adapters.ts";
import { collect, collectLink, plan, tidy, withRole, type Setup } from "../collector/collect.ts";
import { isPersonOnly, mayRead, type Situation, type Source } from "../collector/policy.ts";
import { ADDRESSES, REGISTER, syncRegister } from "../collector/register.ts";
import { reader, Refused } from "../collector/request.ts";
import { csvRows, feedEntries, plain, robotsAllow } from "../collector/text.ts";
import { connect } from "../db/connect.ts";
import { migrate, type Db } from "../db/migrate.ts";

const TODAY = "2026-12-30";
const MONTH = "2026-12-01";
const now: Situation = { today: TODAY, personOnlyHosts: [], feeds: ["https://news.example.com/feed"], autoAddPaused: false };
const good: Source = {
  id: "example", name: "Example", publisher: "Example", lane: "ask_first", clearance: "cleared", cleared_by: "The owner", cleared_on: TODAY, basis: "Its terms allow it", terms_checked: "2026-12-01",
  switched_on: true, stopped_on: null, allowed_hosts: ["news.example.com"], storage_rule: "metadata_only", route: "feed", feed_only: true, adapter: "feed", contact_required: false, found_by: "owner",
};

// Every address the owner alone may read, with the kinds of host name that could slip past a careless check.
const BLOCKED = [
  ...REGISTER.filter((s) => s.lane === "person_only").map((s) => s.url as string),
  "https://mckinsey.com/", "https://www.mckinsey.de/", "https://WWW.MCKINSEY.COM/", "https://www.mckinsey.com./", "https://go.bain.com/", "https://www.pwc.co.nz/", "https://www.pwc.com.au/", "https://www.strategyand.pwc.com/",
  "https://home.kpmg/", "https://assets.kpmg.com/", "https://kpmg.us/", "https://emt.gartnerweb.gartner.com/", "https://help.openai.com/", "https://investor.salesforce.com/", "https://docs.mistral.ai/", "https://news.ycombinator.com/", "https://aws.amazon.com/new/",
];

test("the gate refuses every Person-only site, whatever else is set", () => {
  for (const address of BLOCKED) {
    const host = new URL(address).hostname;
    for (const lane of ["open", "ask_first"] as const) {
      const answer = mayRead({ ...good, lane, clearance: lane === "open" ? "none" : "cleared", feed_only: false, allowed_hosts: [host] }, address, now);
      assert.deepEqual(answer, { ok: false, why: "Only the owner reads this site" }, address);
    }
  }
  assert.ok(isPersonOnly("reports.example.org", ["www.reports.example.org"]), "a site the owner adds later is refused too");
  for (const host of ["docs.aws.amazon.com", "hacker-news.firebaseio.com", "news.example.com", "bainbridge.example.com"]) assert.equal(isPersonOnly(host), false, host);
});

test("the gate says yes only when every check passes", () => {
  const ask = (change: Partial<Source>, address = "https://news.example.com/feed", when = now) => mayRead({ ...good, ...change }, address, when);
  assert.deepEqual(ask({}), { ok: true });
  assert.deepEqual(ask({ lane: "open", clearance: "none" }), { ok: true });
  const no: [Partial<Source>, RegExp, string?, Situation?][] = [
    [{ lane: null }, /no lane/], [{ lane: "person_only" }, /Only the owner/], [{ switched_on: false }, /switched off/], [{ stopped_on: TODAY }, /stopped/],
    [{ terms_checked: null }, /not been checked/], [{ terms_checked: "2027-01-05" }, /not been checked/], [{ terms_checked: "2026-09-28" }, /92 days/],
    [{ clearance: "none" }, /not cleared/], [{ clearance: "withdrawn" }, /withdrew/], [{ cleared_by: null }, /not cleared/], [{ cleared_on: null }, /not cleared/], [{ basis: " " }, /not cleared/],
    [{ found_by: "scout" }, /paused/, undefined, { ...now, autoAddPaused: true }],
    [{ allowed_hosts: [] }, /list of hosts/], [{ feed_only: false }, /list of hosts/, "https://evil.example.com/feed"], [{ feed_only: false }, /list of hosts/, "https://news.example.com.evil.example/"],
    [{}, /feed may be read/, "https://news.example.com/story"], [{}, /https/, "http://news.example.com/feed"], [{}, /https/, "https://user:pass@news.example.com/feed"], [{}, /https/, "https://news.example.com:8443/feed"], [{}, /https/, "file:///etc/passwd"], [{}, /https/, "nonsense"],
  ];
  for (const [change, why, address, when] of no) {
    const answer = ask(change, address, when);
    assert.ok(!answer.ok, `${JSON.stringify(change)} ${address ?? ""} was allowed`);
    assert.match(answer.why, why);
  }
  assert.deepEqual(ask({ terms_checked: "2026-09-29" }), { ok: true }, "day 92 still counts");
});

test("a request is asked about first, and so is every redirect", async () => {
  const seen: string[] = [];
  const net = (async (url: string) => {
    seen.push(url);
    if (url.endsWith("/away")) return new Response(null, { status: 302, headers: { location: "https://www.gartner.com/report" } });
    if (url.endsWith("/near")) return new Response(null, { status: 301, headers: { location: "/feed" } });
    if (url.endsWith("/loop")) return new Response(null, { status: 302, headers: { location: "/loop" } });
    return new Response("fine");
  }) as typeof fetch;
  const get = reader({ gate: async (a) => mayRead({ ...good, feed_only: false }, a, now), pause: 0, net, wait: async () => {} });
  await assert.rejects(get("https://www.mckinsey.com/"), Refused);
  assert.deepEqual(seen, [], "nothing was sent");
  await assert.rejects(get("https://news.example.com/away"), /Sent on to another address: Only the owner reads this site/);
  assert.deepEqual(seen, ["https://news.example.com/away"]);
  assert.equal(await get("https://news.example.com/near"), "fine");
  await assert.rejects(get("https://news.example.com/loop"), /too many times/);
});

test("a source that is down gets three tries, a missing page gets one", async () => {
  let calls = 0;
  const waits: number[] = [];
  const get = (status: number) => reader({ gate: async () => ({ ok: true }), pause: 0, wait: async (ms) => void (ms && waits.push(ms)), net: (async () => (calls++, new Response("", { status }))) as unknown as typeof fetch })("https://news.example.com/");
  await assert.rejects(get(503), /error 503/);
  assert.equal(calls, 3);
  assert.deepEqual(waits, [2_000, 8_000]);
  calls = 0;
  await assert.rejects(get(404), /error 404/);
  assert.equal(calls, 1);
});

test("feeds, pages, data files and robots.txt are read correctly", () => {
  const rss = `<?xml version="1.0"?><rss><channel><title>Site</title><link>https://a.example</link>
    <item><title><![CDATA[Q&A: agents <b>at work</b>]]></title><link>https://a.example/1?x=1&amp;y=2</link><pubDate>Tue, 15 Dec 2026 09:00:00 GMT</pubDate><description>&lt;p&gt;Costs fell &amp;amp; stayed low&lt;/p&gt;</description></item>
    <item><title>No link</title></item><item><title>Script</title><link>javascript:alert(1)</link></item></channel></rss>`;
  assert.deepEqual(feedEntries(rss), [{ title: "Q&A: agents at work", url: "https://a.example/1?x=1&y=2", published: "2026-12-15", text: "Costs fell & stayed low" }]);
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Paper</title><id>https://b.example/id</id><link rel="self" href="https://b.example/self"/><link href="https://b.example/abs" rel="alternate"/><published>2026-12-02T00:00:00Z</published><summary>Text</summary></entry></feed>`;
  assert.deepEqual(feedEntries(atom), [{ title: "Paper", url: "https://b.example/abs", published: "2026-12-02", text: "Text" }]);
  assert.throws(() => feedEntries("<html><body>Please sign in</body></html>"), /not a feed/);
  assert.equal(plain("<style>x</style><p>One&nbsp;two</p><script>bad()</script><!-- hidden --><p>Three</p>"), "One two\nThree");
  assert.deepEqual(csvRows('\ufeffname,note\r\n"A, B","says ""hi""\nthere"\r\nC,\r\n'), [{ name: "A, B", note: 'says "hi"\nthere' }, { name: "C", note: "" }]);
  const robots = "User-agent: other\nDisallow: /\n\nUser-agent: *\nDisallow: /private # note\nDisallow: /*.pdf$\nAllow: /private/open";
  assert.deepEqual(["/rss/", "/private/x", "/private/open/x", "/a.pdf", "/a.pdf?x"].map((path) => robotsAllow(robots, path)), [true, false, true, false, true]);
});

// A fake internet with one page for each real address --------------------------------------------------------------

const rss = (...items: [string, string, string][]) => `<rss><channel>${items.map(([title, url, day]) => `<item><title>${title}</title><link>${url}</link><pubDate>${day}T09:00:00Z</pubDate><description>Example text about ${title === "Garden party" ? "flowers" : "an AI agent"}.</description></item>`).join("")}</channel></rss>`;
const long = (words: string) => `${words} `.repeat(4);
const PAGES: Record<string, string> = {
  [ADDRESSES["google-cloud-notes"]![0]!]: rss(["Gemini update", "https://docs.cloud.google.com/a", "2026-12-03"], ["Gemini in November", "https://docs.cloud.google.com/b", "2026-11-30"]),
  [ADDRESSES["aws-docs"]![0]!]: rss(["Bedrock change", "https://docs.aws.amazon.com/a", "2026-12-04"]),
  [ADDRESSES.epoch![0]!]: "Model,Organization,Publication date\nExample-1,Northwind,2026-12-10\nExample-0,Northwind,2026-10-01\n",
  [ADDRESSES["hiring-lab"]![0]!]: "date,jobcountry,ai_share\n2025-10-31,US,2.0\n2026-10-31,US,3.9\n2026-11-14,US,3.95\n2026-11-30,US,4.0\n",
  [ADDRESSES.nvidia![0]!]: rss(["AI factory", "https://nvidianews.nvidia.com/news/a", "2026-12-08"]),
  [ADDRESSES.microsoft![0]!]: rss(["Copilot news", "https://blogs.microsoft.com/a", "2026-12-08"]),
  [ADDRESSES.microsoft![1]!]: rss(["Garden party", "https://www.microsoft.com/b", "2026-12-08"]),
  [ADDRESSES.google![0]!]: "User-agent: *\nDisallow: /search",
  [ADDRESSES.google![1]!]: rss(["Gemini news", "https://blog.google/a", "2026-12-08"]),
  [ADDRESSES["anthropic-notes"]![0]!]: rss(["Claude release", "https://platform.claude.com/a", "2026-12-08"]),
  [ADDRESSES.techcrunch![0]!]: rss(["AI start-up raises money", "https://techcrunch.com/a", "2026-12-08"]),
  [ADDRESSES["hacker-news"]![0]!]: "[1,2]",
  "https://hacker-news.firebaseio.com/v0/item/1.json": JSON.stringify({ type: "story", title: "Show HN: an AI agent", score: 210, time: Date.parse("2026-12-09") / 1000, url: "https://elsewhere.example" }),
  "https://hacker-news.firebaseio.com/v0/item/2.json": "null",
  [ADDRESSES.vercel![0]!]: `<html><head><title>Report</title><meta property="article:published_time" content="2026-12-01"></head><main><p>Report about AI.</p></main></html>`,
  "https://www.bcg.com/publications/example": "<html><title>Example study</title><article>Text about AI</article></html>",
};
for (const number of Object.values(FILERS)) PAGES[`https://data.sec.gov/submissions/CIK${number}.json`] = JSON.stringify({ filings: { recent: { form: [], filingDate: [], accessionNumber: [], primaryDocument: [] } } });
PAGES[`https://data.sec.gov/submissions/CIK${FILERS.Microsoft}.json`] = JSON.stringify({ filings: { recent: { form: ["10-Q", "4", "10-Q"], filingDate: ["2026-12-02", "2026-12-02", "2026-09-02"], accessionNumber: ["0000789019-26-000001", "x", "y"], primaryDocument: ["q.htm", "z.htm", "w.htm"] } } });
PAGES["https://www.sec.gov/Archives/edgar/data/789019/000078901926000001/q.htm"] = `<p>${long("Weather was mild in the quarter.")}</p><p>${long("Revenue from AI services grew.")}</p>`;

type Call = { url: string; agent: string };
function fakeInternet(change: Record<string, string | number> = {}) {
  const calls: Call[] = [];
  const net = (async (url: string, init: RequestInit) => {
    calls.push({ url, agent: new Headers(init.headers).get("user-agent")! });
    const page = change[url] ?? (url.startsWith("https://export.arxiv.org/api/query?") ? `<feed><entry><title>A field study</title><id>http://arxiv.org/abs/1</id><published>2026-12-06T00:00:00Z</published><summary>Abstract</summary></entry></feed>` : PAGES[url]);
    return typeof page === "string" ? new Response(page) : new Response("", { status: page ?? 404 });
  }) as typeof fetch;
  return { calls, net };
}

const CONTACT = ["tracker", "example.com"].join("@");
let db: Db;
let close: () => Promise<void>;
let folder: string;
const setup = (net: typeof fetch, more: Partial<Setup> = {}): Setup => ({ today: TODAY, contact: CONTACT, folder: `${pathToFileURL(folder).href}/`, net, wait: async () => {}, ...more });
const asPipeline = <T>(job: () => Promise<T>) => withRole(db, "pipeline", job);

before(async () => {
  folder = mkdtempSync(join(tmpdir(), "collector-"));
  ({ db, close } = await connect());
  await db.exec("create role boss login createrole; grant create on schema public to boss; do $$ begin execute format('grant create on database %I to boss', current_database()); end $$; set session authorization boss");
  await migrate(db);
  await withRole(db, "owner", () => syncRegister(db));
});
after(async () => {
  await close();
  rmSync(folder, { recursive: true });
});

test("only the owner's rights can put the register in", async () => {
  await assert.rejects(asPipeline(() => syncRegister(db)), /Only the owner changes|clearly allow/);
  const { rows } = await db.query<{ yes: boolean }>("select pg_has_role(current_user, 'owner', 'usage') as yes");
  assert.equal(rows[0]!.yes, false, "the rights are given back");
});

test("the plan refuses every Person-only source and goes nowhere", async () => {
  const lines = await withRole(db, "pipeline", () => plan(db, "2027-01-02"));
  const personOnly = lines.filter((l) => l.lane === "person_only");
  assert.equal(personOnly.length, 15);
  for (const line of personOnly) assert.match(line.answer, /^No: Only the owner/);
  const open = lines.filter((l) => l.lane === "open").map((l) => l.answer);
  assert.equal(open.filter((a) => a === "Yes").length, 6);
  assert.equal(open.filter((a) => a === "No: The source is switched off").length, 6);
  assert.ok(open.every((a) => /^(Yes|Only pages you pick|No: The source is switched off)$/.test(a)), "nothing else is read by itself until it is connected");
});

test("a month is collected once, kept by each source's rules, and never twice", async () => {
  const first = fakeInternet();
  const { run, lines } = await asPipeline(() => collect(db, "automatic", MONTH, setup(first.net)));
  assert.equal(run, "2026-12:open");
  assert.deepEqual(Object.fromEntries(lines.map((l) => [l.source, [l.result, l.found, l.added]])), {
    arxiv: ["read", 1, 1], "aws-docs": ["read", 1, 1], epoch: ["read", 1, 1], "google-cloud-notes": ["read", 1, 1], "hiring-lab": ["read", 1, 1], "sec-edgar": ["read", 1, 1],
  });
  assert.ok(first.calls.every((c) => c.agent.includes(CONTACT) === new URL(c.url).hostname.endsWith("sec.gov")), "only the SEC is sent the contact address");
  assert.ok(first.calls.every((c) => !isPersonOnly(new URL(c.url).hostname)));

  const { rows } = await asPipeline(() => db.query("select source_id, title, stored_copy from tracker.document order by source_id"));
  const filing = rows.find((r) => r.source_id === "sec-edgar")!;
  const text = readFileSync(new URL(filing.stored_copy, setup(first.net).folder), "utf8");
  assert.match(text, /Revenue from AI/);
  assert.doesNotMatch(text, /Weather/);
  const models = rows.find((r) => r.source_id === "epoch")!;
  assert.doesNotMatch(readFileSync(new URL(models.stored_copy, setup(first.net).folder), "utf8"), /Example-0/);

  const again = await asPipeline(() => collect(db, "automatic", MONTH, setup(fakeInternet().net)));
  assert.equal(again.run, run);
  assert.ok(again.lines.every((l) => l.result === "read" && l.added === 0));
});

test("job adverts count while the file is one month behind, and not when it is older", async () => {
  const address = ADDRESSES["hiring-lab"]![0]!;
  const { rows: [saved] } = await asPipeline(() => db.query("select title, published::text, stored_copy from tracker.document where source_id = 'hiring-lab'"));
  assert.deepEqual([saved!.title, saved!.published], ["AI in job adverts, to 2026-11-30", "2026-11-30"]);
  const text = readFileSync(new URL(saved!.stored_copy, setup(fakeInternet().net).folder), "utf8");
  assert.match(text, /2026-10-31: ai_share 3\.9\./);
  assert.doesNotMatch(text, /3\.95|2025-10-31/, "only the last reading of each month, one year back");
  const { calls, net } = fakeInternet({ [address]: "date,jobcountry,ai_share\n2026-10-31,US,3.9\n" });
  const { lines } = await asPipeline(() => collect(db, "automatic", MONTH, setup(net), "hiring-lab"));
  assert.deepEqual(lines.map((l) => [l.source, l.result, l.found]), [["hiring-lab", "read", 0]]);
  assert.deepEqual(calls.map((c) => c.url), [address], "only the source asked for is read");
});

test("the cleared sources keep no lasting copy, and headline-only sources keep no text at all", async () => {
  const { calls, net } = fakeInternet();
  const { lines } = await asPipeline(() => collect(db, "one_click", MONTH, setup(net)));
  const NEW = ["accenture", "hugging-face", "samsung"]; // cleared on 1 January 2027, two days after this test's date
  assert.ok(lines.filter((l) => NEW.includes(l.source)).every((l) => l.result === "refused"), "nothing is read before the day it was cleared");
  assert.deepEqual(Object.fromEntries(lines.filter((l) => !NEW.includes(l.source)).map((l) => [l.source, [l.result, l.added]])), { "anthropic-notes": ["read", 1], google: ["read", 1], "hacker-news": ["read", 1], microsoft: ["read", 1], nvidia: ["read", 1], techcrunch: ["read", 1], vercel: ["read", 1] });
  const allowed = new Set([...Object.values(ADDRESSES).flat()]);
  assert.ok(calls.every((c) => allowed.has(c.url) || c.url.startsWith("https://hacker-news.firebaseio.com/v0/item/")), "no link inside a feed was opened");
  await asPipeline(async () => {
    const { rows } = await db.query("select count(*)::int as n from tracker.document d join tracker.source s on s.id = d.source_id where s.lane = 'ask_first' and stored_copy is not null");
    assert.equal(rows[0]!.n, 0);
  });
  assert.equal(readdirSync(join(folder, "working", "2026-12-one_click")).length, 5, "TechCrunch and Hacker News left no text");
  assert.equal(existsSync(join(folder, "documents", "nvidia")), false);
  const story = "https://hacker-news.firebaseio.com/v0/item/1.json";
  const later = await asPipeline(() => collect(db, "one_click", MONTH, setup(fakeInternet({ [story]: PAGES[story]!.replace("210", "350") }).net)));
  assert.ok(later.lines.every((l) => l.added === 0), "a headline is not saved again when its points change");
});

test("one broken source is marked and the rest carry on; most broken means a failed run", async () => {
  const one = await asPipeline(() => collect(db, "automatic", "2026-11-01", setup(fakeInternet({ [ADDRESSES.epoch![0]!]: "Name,Maker\nx,y\n" }).net, { contact: undefined })));
  const by = Object.fromEntries(one.lines.map((l) => [l.source, l]));
  assert.match(by.epoch!.reason!, /has changed: there is no "model" column/);
  assert.equal(by["sec-edgar"]!.result, "refused");
  assert.equal(by.arxiv!.result, "read");
  const all = await asPipeline(() => collect(db, "one_click", "2026-11-01", setup((async () => new Response("", { status: 500 })) as unknown as typeof fetch)));
  assert.ok(all.lines.every((l) => l.result !== "read"));
  await asPipeline(async () => {
    const { rows } = await db.query("select id, state from tracker.run where covers_month = '2026-11-01' order by id");
    assert.deepEqual(rows, [{ id: "2026-11:one_click", state: "failed" }, { id: "2026-11:open", state: "waiting" }]);
    const { rows: log } = await db.query("select count(*)::int as n from tracker.collection where result <> 'read' and reason is not null");
    assert.equal(log[0]!.n, 15);
  });
});

test("one page can be added by link, only from a source cleared for that", async () => {
  const { calls, net } = fakeInternet();
  const line = await asPipeline(() => collectLink(db, "https://www.bcg.com/publications/example", setup(net)));
  assert.deepEqual([line.source, line.added], ["bcg", 1]);
  for (const address of ["https://www.mckinsey.com/x", "https://elsewhere.example/", "https://nvidianews.nvidia.com/news/a", "nonsense"]) await assert.rejects(asPipeline(() => collectLink(db, address, setup(net))), Refused);
  assert.equal(calls.length, 1);
});

test("withdrawing clearance works at once, even in the middle of a run, and the register never brings it back", async () => {
  const { calls, net } = fakeInternet();
  const slow = (async (url: string, init: RequestInit) => {
    if (url === ADDRESSES.microsoft![0]) await db.exec("reset role; grant owner to current_user; set role owner; update tracker.source set clearance = 'withdrawn' where id = 'microsoft'; reset role; revoke owner from current_user; set role pipeline");
    return net(url, init);
  }) as typeof fetch;
  await withRole(db, "owner", () => db.query("update tracker.source set switched_on = false where lane = 'ask_first' and id <> 'microsoft'"));
  const { lines } = await asPipeline(() => collect(db, "one_click", MONTH, setup(slow)));
  assert.equal(lines.find((l) => l.source === "microsoft")!.reason, "The owner withdrew clearance");
  assert.deepEqual(calls.map((c) => c.url), [ADDRESSES.microsoft![0]]);
  await withRole(db, "owner", () => syncRegister(db));
  await asPipeline(async () => {
    const { rows } = await db.query("select id, clearance, switched_on from tracker.source where id in ('microsoft', 'nvidia') order by id");
    assert.deepEqual(rows, [{ id: "microsoft", clearance: "withdrawn", switched_on: true }, { id: "nvidia", clearance: "cleared", switched_on: false }]);
  });
});

test("borrowed texts are removed after 7 days and lasting copies after a year", () => {
  const place = mkdtempSync(join(tmpdir(), "tidy-"));
  const put = (name: string, days: number) => {
    mkdirSync(join(place, name, ".."), { recursive: true });
    writeFileSync(join(place, name), "text");
    const then = Date.now() / 1000 - days * 86_400;
    utimesSync(join(place, name), then, then);
  };
  put("working/run/new.txt", 6); put("working/run/old.txt", 8); put("documents/a/new.txt", 300); put("documents/a/old.txt", 366); put("trial.json", 900);
  tidy(`${pathToFileURL(place).href}/`);
  assert.deepEqual(["working/run/new.txt", "working/run/old.txt", "documents/a/new.txt", "documents/a/old.txt", "trial.json"].map((name) => existsSync(join(place, name))), [true, false, true, false, true]);
  rmSync(place, { recursive: true });
});

test("the register holds the 56 agreed sources, and January's reading list has 12", async () => {
  const how = (s: Record<string, unknown>) => (s.needs_first ? "off" : s.lane);
  const count = (what: string) => REGISTER.filter((s) => how(s) === what).length;
  assert.deepEqual([REGISTER.length, count("open"), count("ask_first"), count("person_only"), count("off")], [56, 19, 16, 15, 6]);
  for (const s of REGISTER) assert.ok(s.covers && s.terms_say && s.terms_checked && String(s.terms_url).startsWith("https://"), s.id);
  for (const s of REGISTER.filter((s) => s.needs_first)) assert.equal(s.switched_on, false, `${s.id} is off`);
  const { db, close } = await connect();
  try {
    await migrate(db);
    await syncRegister(db);
    const due = async (month: string) => (await db.query<{ id: string }>("select s.id from tracker.source s where tracker.is_due(s, $1::date) order by reading_order", [month])).rows.map((r) => r.id);
    const monthly = ["mckinsey", "bain", "pwc", "kpmg", "gartner", "openai", "aws-whats-new", "salesforce-news", "mistral", "xai"];
    assert.deepEqual(await due("2027-01-01"), [...monthly, "carta", "wef-jobs"]);
    assert.deepEqual(await due("2027-02-01"), [...monthly, "tcs"]);
  } finally { await close(); }
});

test("changed terms stop a source, and only a written permission opens one of the few sites, never a firm", () => {
  const today = "2027-01-02", now = { today, personOnlyHosts: ["www.gartner.com"], feeds: [], autoAddPaused: false };
  const permitted = { id: "openai", name: "OpenAI", publisher: "OpenAI", lane: "ask_first", clearance: "cleared", cleared_by: "The owner", cleared_on: today, basis: "Written permission", terms_checked: today, switched_on: true, stopped_on: null,
    allowed_hosts: ["openai.com"], storage_rule: "metadata_only", route: "single_page", feed_only: false, adapter: null, contact_required: false, found_by: "owner", permission_by: "A person, their role" } as const;
  const ask = (more: object, address = "https://openai.com/news") => mayRead({ ...permitted, allowed_hosts: ["openai.com"], ...more }, address, now).ok;
  assert.equal(ask({}), true);
  assert.equal(ask({ permission_by: null }), false);
  assert.equal(ask({ terms_changed_on: today }), false);
  assert.equal(ask({}, "https://help.openai.com/x"), false);
  assert.equal(ask({ allowed_hosts: ["www.mckinsey.com"] }, "https://www.mckinsey.com/x"), false);
  assert.equal(ask({ allowed_hosts: ["www.gartner.com"] }, "https://www.gartner.com/x"), false);
});
