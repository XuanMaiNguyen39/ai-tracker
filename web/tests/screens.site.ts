/** Package 2's checks on the built site, in a real browser with made-up data: npm run build && npm run test:site */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { after, before, test } from "node:test";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium, type Browser, type Page } from "playwright-core";
import { connect } from "../db/connect.ts";
import { add, addScore } from "../db/fill.ts";
import { migrate, type Db } from "../db/migrate.ts";
import { addDeskSample, loadSample } from "../db/sample.ts";
import { createSession, readSettings } from "../src/lib/identity.ts";

const env = { VERCEL_APP_CLIENT_ID: "cl_test", OWNER_VERCEL_ID: "owner", SESSION_SECRET: "s".repeat(32), DATABASE_URL: "", NEXT_TELEMETRY_DISABLED: "1" };
const PORTS = { sample: 3471, stopped: 3472, empty: 3473, none: 3474, desk: 3475 };
type Site = keyof typeof PORTS;
const LAPTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const SMALLEST = { width: 320, height: 640 };
const PAGES = ["/old", "/map", "/items/ITEM-0001", "/items/ITEM-0008", "/search", "/search?q=nothing-like-this", "/desk", "/desk?step=read", "/desk?step=review", "/desk?step=review&tab=chances", "/desk?step=review&tab=themes", "/desk?step=review&tab=finds", "/desk?step=finish", "/desk/sources", "/desk/sources?how=you&open=example-firm-a", "/desk/sources?q=example"];

const servers: ChildProcess[] = [];
let browser: Browser;
let cookie: string;

/** The sample, then a run that stops and a month without Gold. */
async function stopped(db: Db) {
  await loadSample(db);
  await db.exec("begin; set local search_path = tracker"); // a score and its evidence must arrive together
  const run = await add(db, "run", { kind: "automatic", covers_month: "2027-01-01", started_on: "2027-01-05", started_at: "2027-01-05T00:00:00Z", cap_cents: 1600, cost_cents: 0, state: "stopped", step: "read the sources" });
  const { rows } = await db.query("select i.id, s.id as score, e.id as evidence from item i join score s on s.id = i.current_score_id join evidence e on e.item_id = i.id where s.label = 'Gold'");
  for (const gold of rows as any[]) {
    const score = await addScore(db, { item: gold.id, run, levels: [1, 4, 3, 4, 3], evidence: [gold.evidence] });
    await db.query("update item set current_score_id = $2 where id = $1", [gold.id, score]);
  }
  await db.exec("commit");
}

/** The sample, with one development the checker held back. This site is the one whose records the tests change. */
async function held(db: Db) {
  await loadSample(db);
  await db.query("update tracker.item set status = 'candidate', owner_note = 'The checker questioned: the title' where id = (select min(id) from tracker.item where status = 'listed')");
  await db.query("update tracker.run set state = 'finished' where covers_month = (select max(month) from tracker.issue)");
  await addDeskSample(db);
}

before(async () => {
  const fill: Record<Site, ((db: Db) => Promise<void>) | null> = { sample: loadSample, stopped, empty: async () => {}, none: null, desk: held };
  await Promise.all(Object.entries(fill).map(async ([name, load]) => {
    const folder = `.local/test-${name}`;
    rmSync(folder, { recursive: true, force: true });
    if (load) {
      mkdirSync(folder, { recursive: true });
      const { db, close } = await connect(undefined, folder);
      await migrate(db);
      await load(db);
      // The desk's month closes by itself on 8 January, so the tests fix the day.
      await db.exec("create or replace function tracker.clock() returns timestamptz language sql stable return '2027-01-02T09:00+13'::timestamptz");
      await close();
    }
    servers.push(spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORTS[name as Site])], { env: { ...process.env, ...env, TRACKER_FOLDER: load ? folder : "" }, stdio: "ignore" }));
  }));
  cookie = `__Host-session=${await createSession(readSettings(env))}`;
  for (const port of Object.values(PORTS)) for (let i = 0; !(await fetch(`http://localhost:${port}/sign-in`).catch(() => null)); i++) {
    if (i > 80) throw new Error(`The site on port ${port} did not answer in time.`);
    await new Promise((done) => setTimeout(done, 250));
  }
  browser = await chromium.launch({ channel: "chrome" });
});
after(async () => {
  await browser?.close();
  servers.forEach((s) => s.kill());
});

async function open(path: string, { site = "sample" as Site, view = LAPTOP, scripts = true } = {}): Promise<Page> {
  const context = await browser.newContext({ viewport: view, javaScriptEnabled: scripts });
  // A real cookie, so it also travels when a form's answer sends the browser on.
  await context.addCookies([{ name: cookie.split("=")[0]!, value: cookie.slice(cookie.indexOf("=") + 1), domain: "localhost", path: "/", secure: true, httpOnly: true, sameSite: "Lax" }]);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const answer = await page.goto(`http://localhost:${PORTS[site]}${path}`, { waitUntil: "networkidle" });
  assert.ok(answer!.status() < 500 || site === "none", `${path} failed with ${answer!.status()}`); // a broken page can look tidy
  return page;
}
const words = async (page: Page) => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const done = (page: Page) => page.context().close();

test("every page passes the accessibility scan and fits its screen", async () => {
  for (const view of [LAPTOP, PHONE, SMALLEST]) await Promise.all(PAGES.map(async (path) => {
    const page = await open(path, { view });
    const label = `${path} at ${view.width}`;
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
    assert.deepEqual(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target).join(" | ")}`), [], label);
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0, `${label} scrolls sideways`);
    await done(page);
  }));
});

test("pages load without errors and with under 200 KB of browser code, most of it the framework", async () => {
  for (const path of PAGES) {
    const context = await browser.newContext({ extraHTTPHeaders: { cookie } });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto(`http://localhost:${PORTS.sample}${path}`, { waitUntil: "networkidle" });
    const bytes = await page.evaluate(() => (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter((r) => r.name.endsWith(".js")).reduce((sum, r) => sum + r.encodedBodySize, 0));
    assert.deepEqual(errors, [], path);
    assert.ok(bytes > 0 && bytes < 200_000, `${path} sends ${bytes} bytes`);
    await context.close();
  }
});

test("a calendar item opens in place, by keyboard, and its address can be shared", async () => {
  const page = await open("/old");
  const box = page.getByRole("button", { name: /Coding helpers/ });
  await box.focus();
  await page.keyboard.press("Enter");
  assert.equal(await box.getAttribute("aria-pressed"), "true");
  assert.ok(await page.getByRole("heading", { name: "Coding helpers speed up routine work" }).isVisible());
  const address = new URL(page.url());
  await done(page);
  const again = await open(address.pathname + address.search);
  assert.ok(await again.getByRole("heading", { name: "Coding helpers speed up routine work" }).isVisible());
  await done(again);
});

test("a point on the map opens its insight, and the reader switch changes the advice", async () => {
  for (const view of [LAPTOP, PHONE]) {
    const page = await open("/map", { view });
    const point = page.getByRole("button", { name: /Show insight: Assistants for support teams/ });
    await point.click();
    assert.equal(await point.getAttribute("aria-pressed"), "true");
    const card = page.locator("article", { hasText: "Assistants for support teams" });
    assert.equal(await card.getByRole("button").getAttribute("aria-expanded"), "true");
    await page.waitForTimeout(1200);
    const top = (await card.boundingBox())!.y;
    const map = (await page.getByRole("region", { name: "Evidence map" }).boundingBox())!;
    assert.ok(top >= (view === PHONE ? map.y + map.height - 2 : 0) && top < view.height, `the insight is in view, at ${top}`);
    await page.getByRole("button", { name: "Student" }).click();
    assert.match(await card.innerText(), /Learn now\. Learn how the measurement was done\./);
    assert.match(page.url(), /reader=student/);
    await done(page);
  }
});

test("the map can be read as a table, and scrolling the list marks the matching point", async () => {
  const page = await open("/map");
  await page.locator(".list").evaluate((list) => list.scrollTo(0, list.scrollHeight));
  await page.waitForTimeout(200);
  assert.equal(await page.locator('.pt[aria-pressed="true"]:visible').count(), 1);
  assert.equal(await page.getByRole("button", { name: /Show insight: An insurer/ }).getAttribute("aria-pressed"), "false");
  await page.getByRole("button", { name: "Show as a table" }).click();
  assert.equal(await page.getByRole("row").count(), 9);
  await done(page);
});

test("the Issue menu opens another month and keeps it on the other pages", async () => {
  const page = await open("/old");
  await page.getByLabel("Issue").selectOption({ label: "October 2026" });
  await page.waitForURL(/issue=2026-10/);
  assert.match(await words(page), /As published on/);
  await page.getByRole("link", { name: "Evidence map", exact: true }).click();
  await page.waitForURL(/\/map\?issue=2026-10/);
  await done(page);
});

test("the content is there without browser code", async () => {
  const page = await open("/old", { scripts: false });
  assert.match(await words(page), /A testing start-up raises its first round/);
  await done(page);
});

// The ten special states the design names, and three more the site can meet.
const STATES: [name: string, path: string, site: Site, expected: RegExp][] = [
  ["not scored yet", "/items/ITEM-0008", "sample", /Value score Not scored yet/],
  ["not yet reviewed", "/map", "sample", /Not yet reviewed/],
  ["caution", "/items/ITEM-0004", "sample", /Caution\. The company reversed part of the change\./],
  ["provisional", "/search?q=reasoning", "sample", /A new model plans longer tasks/],
  ["provisional, with its date", "/old?item=ITEM-0013", "sample", /Provisional, found 9 December 2026/],
  ["no Gold this month", "/map", "stopped", /No development reached Gold this month\./],
  ["source not read", "/old?issue=2026-10", "sample", /Fabrikam Partners: not read this month\./],
  ["run stopped", "/old", "stopped", /The January 2027 run stopped at this step: read the sources\. Everything already published is still here\./],
  ["no results", "/search?topic=skills_careers&label=Gold", "sample", /No items match Skills and careers and Gold\. Clear the search and filters/],
  ["frozen, with its correction", "/old?issue=2026-11", "sample", /As published on .* Go to the current month Corrected on 5 December 2026: “Companies must keep/],
  ["first issue", "/old?issue=2026-10", "sample", /This is the first issue, so there is nothing to compare yet\. From November/],
  ["held below Gold", "/items/ITEM-0009", "sample", /held at Promising/],
  ["nothing recorded", "/old", "empty", /Nothing has been added yet\./],
  ["no database", "/old", "none", /The records can’t be reached/],
];
for (const [name, path, site, expected] of STATES) {
  test(`state: ${name}`, async () => {
    for (const view of [LAPTOP, SMALLEST]) {
      const page = await open(path, { site, view });
      assert.match(await words(page), expected);
      assert.ok((await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0, "scrolls sideways");
      await done(page);
    }
  });
}

const desk = (where: string, more: { scripts?: boolean } = {}) => open(`/desk?step=${where}`, { site: "desk", ...more });
const entry = (page: Page, name: string | RegExp) => page.locator(".it", { has: page.getByRole("heading", { name }) });

test("a stranger cannot reach the desk's actions", async () => {
  const page = await desk("start");
  const name = await page.locator("form input[name^='$ACTION_ID']").first().getAttribute("name");
  await done(page);
  const body = new FormData();
  for (const [key, value] of [[name!, ""], ["month", "2026-12-01"], ["sure", "yes"]] as const) body.set(key, value);
  const answer = await fetch(`http://localhost:${PORTS.desk}/desk`, { method: "POST", body, redirect: "manual" });
  assert.equal(answer.status, 303);
  assert.match(answer.headers.get("location")!, /\/sign-in$/);
});

test("the owner starts the month, and pressing twice starts nothing twice", async () => {
  const [page, second] = [await desk("start"), await desk("start")];
  for (const p of [page, second]) {
    await p.getByRole("button", { name: "Start the December run" }).click();
    await p.getByRole("button", { name: "December run started" }).waitFor();
  }
  assert.match(await words(page), /December run started/);
  await done(second);
  await done(page);
});

test("a note keeps its draft, asks for every part, and holds the quote apart", async () => {
  const page = await desk("read");
  const first = await page.locator(".fl0 [aria-current]").innerText();
  await page.getByLabel(/^Title/).fill("Example yearly report");
  await page.getByLabel(/^Date/).fill("2026-12-10");
  await page.getByText("Draft kept", { exact: true }).waitFor();
  await page.reload();
  assert.equal(await page.getByLabel(/^Title/).inputValue(), "Example yearly report");
  await page.getByRole("button", { name: "Save and next" }).click();
  await page.getByText("Kept as a draft. Still missing: what they found, how they know and why it matters.").waitFor();
  await page.getByLabel(/^What they found/).fill("A made-up finding");
  await page.getByLabel(/^How they know/).fill("A made-up survey");
  await page.getByLabel(/^Why it matters/).fill("A made-up reason");
  await page.getByText("Keep a word-for-word quote").click();
  await page.getByLabel("Quote, only for you").fill("A made-up quote");
  await page.getByRole("button", { name: "Save and next" }).click();
  await page.getByText("Saved.", { exact: true }).waitFor();
  assert.match(await words(page), /1 of 2 done/);
  assert.notEqual((await page.locator(".fl0 [aria-current]").innerText()).split("\n")[0], first.split("\n")[0], "the next source opens");
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByText("Skipped. It counts as unread.").waitFor();
  assert.match(await words(page), /1 of 2 done/);
  await done(page);
});

test("the owner accepts, lowers and rejects, and lowering or rejecting needs a reason", async () => {
  const page = await desk("review");
  const left = async () => Number((await words(page)).match(/(\d+) signals still need you/)![1]);
  const all = await left();
  assert.match(await page.locator(".it").first().innerText(), /The checker questioned: the title/, "what the checker held back comes first");
  await page.locator(".it").first().getByRole("button", { name: /^Accept/ }).click();
  await page.getByText("Accepted.", { exact: true }).waitFor();
  assert.equal(await left(), all - 1);

  const lower = entry(page, "Contract review tool cuts legal costs");
  await lower.getByText("Lower", { exact: false }).first().click();
  await lower.getByRole("button", { name: "Lower it" }).click();
  assert.match(page.url(), /done=accepted/, "without a reason the browser does not send it");
  await lower.getByLabel(/^Why\?/).first().fill("The sample is small");
  await lower.getByLabel("Lower it to").selectOption("watch");
  await lower.getByRole("button", { name: "Lower it" }).click();
  await page.getByText(/^Lowered\./).waitFor();
  assert.equal(await left(), all - 2);

  const gone = entry(page, "A large vendor widens its agent platform");
  await gone.locator("summary", { hasText: "Reject" }).click();
  await gone.getByLabel(/^Why\?/).last().fill("Not new");
  await gone.getByRole("button", { name: "Reject it" }).click();
  await page.getByText(/^Rejected\./).waitFor();
  await done(page);
  const reader = await open("/search?q=vendor+widens+its+agent+platform", { site: "desk" });
  assert.match(await words(reader), /No items match/);
  await done(reader);
});

test("a chance can only change by taking a signal out, and putting it back restores it", async () => {
  const page = await desk("review&tab=chances");
  const chance = () => entry(page, "Example returns (made up)");
  const now = async () => (await chance().locator(".mvn").innerText()).replace(/\s+/g, " ");
  assert.equal(await page.locator("input[type=number], input[type=range]").count(), 0);
  const first = await now();
  await chance().locator("summary", { hasText: "Take it out" }).first().click();
  await chance().getByLabel("Why?").first().fill("Counted twice");
  await chance().getByRole("button", { name: "Take it out" }).first().click();
  await page.getByText("Taken out, and the chance has been worked out again.").waitFor();
  assert.notEqual(await now(), first);
  assert.match(await chance().innerText(), /was taken out: Counted twice\./);
  await chance().getByRole("button", { name: /^Put it back/ }).click();
  await page.getByText("Put back, and the chance has been worked out again.").waitFor();
  assert.equal(await now(), first);
  await done(page);
});

test("themes and new finds change only when the owner says so", async () => {
  const page = await desk("review&tab=themes");
  assert.match(await entry(page, "Start following Example new theme").innerText(), /Prediction: .*Starting chance: 45%/s);
  await entry(page, "Stop following Example models").getByRole("button", { name: /^Keep as it is/ }).click();
  await page.getByText("Kept as it is.", { exact: true }).waitFor();
  await entry(page, "Start following Example new theme").getByRole("button", { name: /^Approve/ }).click();
  await page.getByText("Approved.", { exact: true }).waitFor();
  await page.goto(`http://localhost:${PORTS.desk}/desk?step=review&tab=finds`);
  assert.equal(await entry(page, /^Example report 2/).getByRole("button", { name: /^Follow|^Read this/ }).count(), 0, "terms that bar machines leave only the owner");
  await entry(page, /^Example report 2/).getByRole("button", { name: /^I will read it/ }).click();
  await page.getByText("Saved.", { exact: true }).waitFor();
  await entry(page, /^Example report 3/).getByRole("button", { name: /^Stop this publisher/ }).click();
  await page.getByText(/^Stopped from the next run/).waitFor();
  await page.getByRole("button", { name: "Pause it" }).click();
  await page.getByText(/^Paused\. New publishers now wait/).waitFor();
  await page.getByText("Add a link you found").click();
  await page.getByLabel(/^Link/).fill("https://found.example.com/report");
  await page.getByLabel(/^Why it caught your eye/).fill("A made-up reason");
  await page.getByRole("button", { name: "Add it to this month" }).click();
  await page.getByText(/^Added\. Choose below/).waitFor();
  assert.match(await words(page), /found\.example\.com/);
  await done(page);
});

test("a source's terms are confirmed only after opening them, and clearing one needs all three answers", async () => {
  const page = await open("/desk/sources?q=Example+Research", { site: "desk" });
  const source = page.locator("details.src").first();
  await source.locator("summary").first().click();
  assert.equal(await source.getByRole("button", { name: /^Terms (are|have)/ }).count(), 0);
  await page.context().route("https://**", (route) => route.fulfill({ body: "Example terms" }));
  await source.getByRole("link", { name: /^Open the (terms|page)/ }).click();
  await source.getByRole("button", { name: /^Terms have changed/ }).click();
  await page.getByText(/^Stopped until the terms are checked again/).waitFor();
  assert.match(await words(page), /Stopped, terms changed/);

  await page.goto(`http://localhost:${PORTS.desk}/desk/sources?how=you&open=example-firm-a`);
  await page.locator("summary", { hasText: "Let us read it for you" }).click();
  await page.getByRole("button", { name: "Clear it" }).click();
  assert.doesNotMatch(page.url(), /done=/, "empty answers are not sent");
  await page.getByLabel("Who gave it").fill("Example person, communications");
  await page.getByLabel("Date they gave it").fill("2026-12-20");
  await page.getByLabel("What it covers").fill("Its news page, monthly");
  await page.getByRole("button", { name: "Clear it" }).click();
  await page.getByText(/^Cleared\. From the next run/).waitFor();
  await page.getByRole("button", { name: /^Withdraw clearance/ }).click();
  await page.getByText(/^Permission withdrawn/).waitFor();
  await done(page);
});

test("the desk works without browser code, and closing a month needs a tick and fixes it", async () => {
  const page = await desk("finish", { scripts: false });
  await page.getByText(/^Which /).click();
  await page.getByRole("button", { name: /^Add to January/ }).first().click();
  assert.match(await words(page), /Added to next month\./);
  await page.locator("summary", { hasText: "Close December 2026" }).click();
  await page.getByRole("checkbox").evaluate((box: HTMLInputElement) => { box.required = false; });
  await page.getByRole("button", { name: "Yes, close it" }).click();
  assert.match(await words(page), /The month is still open\. Tick the box first\./);
  await page.locator("summary", { hasText: "Close December 2026" }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Yes, close it" }).click();
  assert.match(await words(page), /January 2027, in four steps\..*The month is closed and fixed\./);
  await done(page);
});

test("addresses that do not exist say so", async () => {
  for (const path of ["/old?issue=1999-01", "/items/ITEM-9999", "/items/x'--", "/nope"]) {
    const page = await open(path);
    assert.match(await words(page), /Nothing is here/, path);
    await done(page);
  }
});

// On My Radar
const SMALL_LAPTOP = { width: 1366, height: 768 };
const SHORT_LAPTOP = { width: 1366, height: 650 };
const SHORT_PHONE = { width: 390, height: 760 };
const radar = async (view = SMALL_LAPTOP, site: Site = "sample") => {
  const page = await open("/radar", { view, site });
  await page.getByRole("button", { name: "Skip the opening" }).click();
  await page.locator('.op.end').waitFor();
  return page;
};
const places = (page: Page) => page.locator(".dt").evaluateAll((all) => all.map((d) => (d as HTMLElement).style).filter((d) => d.visibility === "visible").map((d) => `${d.left} ${d.top}`));

for (const [name, view] of [["a small laptop", SMALL_LAPTOP], ["a short laptop", SHORT_LAPTOP], ["a wide window", { width: 1440, height: 820 }], ["a phone", PHONE], ["a short phone", SHORT_PHONE]] as const) test(`The radar and its timeline fit one screen on ${name}`, async () => {
  const page = await radar(view);
  await page.waitForTimeout(1700); // the opening's last movement
  const seen = await page.evaluate(() => ({ line: document.querySelector("#tl")!.getBoundingClientRect().bottom, over: document.documentElement.scrollWidth - innerWidth, title: document.querySelector("h1")!.getClientRects().length, height: document.querySelector("h1 .wd")!.getBoundingClientRect().height, size: parseFloat(getComputedStyle(document.querySelector("h1 .wd")!).fontSize) }));
  assert.ok(seen.line <= view.height + 0.5, `the timeline ends at ${seen.line}`);
  assert.ok(seen.over <= 0, "the page is wider than the screen");
  assert.ok(seen.height < seen.size * 1.6, "the title takes more than one line");
  await page.context().close();
});

test("The opening can be skipped, plays once a visit, and is not shown with reduced motion", async () => {
  const page = await radar();
  await page.reload();
  assert.equal(await page.getByRole("button", { name: "Replay the opening" }).count(), 1);
  await page.context().close();
  const calm = await open("/radar");
  await calm.evaluate(() => sessionStorage.clear());
  await calm.emulateMedia({ reducedMotion: "reduce" });
  await calm.reload();
  assert.equal(await calm.locator('.op.end').count(), 1);
  assert.equal(await calm.locator(".pmb").isVisible(), false, "nothing moves, so there is nothing to pause");
  await calm.context().close();
});

test("Nothing in the header touches anything else, from a small window to a big screen", async () => {
  const page = await radar({ width: 1440, height: 820 });
  for (const path of ["/radar", "/signals"]) {
    await page.goto(new URL(path, page.url()).href, { waitUntil: "load" });
    for (const width of [390, 901, 1024, 1070, 1147, 1241, 1280, 1312, 1352, 1440, 1470, 1512, 1728, 1920, 2560]) {
      await page.setViewportSize({ width, height: 820 });
      await page.waitForTimeout(100);
      const close = await page.evaluate(() => {
        const parts = [...document.querySelectorAll("header .pg0, header > a, .pmb, nav a")].map((e) => [e.className || e.textContent, e.getBoundingClientRect()] as const);
        return parts.flatMap(([a, r], i) => parts.slice(i + 1).filter(([, q]) => r.left < q.right + 8 && q.left < r.right + 8 && r.top < q.bottom && q.top < r.bottom).map(([b]) => `${a} and ${b}`));
      });
      assert.deepEqual(close, [], `${path} at ${width}`);
    }
  }
  await page.context().close();
});

test("The menu keeps one height from page to page, and no page is wider than a mid-size window", async () => {
  for (const view of [{ width: 700, height: 1000 }, { width: 834, height: 1112 }, { width: 1024, height: 768 }, { width: 1440, height: 900 }]) {
    const tops: number[] = [];
    for (const path of ["/signals", "/ideas", "/skills"]) {
      const page = await open(path, { view });
      tops.push(Math.round((await page.locator("header nav a").first().boundingBox())!.y));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} at ${view.width}`);
      await page.context().close();
    }
    assert.ok(Math.max(...tops) - Math.min(...tops) <= 1, `${view.width}: ${tops}`);
  }
});

test("The menu is the same on every page: its place, gaps and colours, with the motion button right beside it", async () => {
  const page = await radar({ width: 1440, height: 820 });
  const seen: Record<number, string[]> = {};
  for (const path of ["/radar", "/signals", "/ideas", "/skills", "/desk", "/desk/sources"]) {
    await page.goto(new URL(path, page.url()).href, { waitUntil: "load" });
    for (const width of [390, 600, 834, 901, 1030, 1100, 1170, 1181, 1279, 1280, 1336, 1366, 1440, 1920]) {
      await page.setViewportSize({ width, height: 820 });
      await page.waitForTimeout(100);
      const { menu, gap, words } = await page.evaluate(() => {
        const links = [...document.querySelectorAll("header nav a")], box = (e: Element) => e.getBoundingClientRect(), look = (e: Element) => getComputedStyle(e);
        const button = document.querySelector(".pmb"), small = links[0]!.querySelector("small")!;
        return {
          menu: JSON.stringify([links.map((a) => [box(a).left, box(a).top, box(a).height].map(Math.round)), look(small).color, look(small).display, look(links[0]!.querySelector("span")!).color, look(document.querySelector("header nav [aria-current]")!).borderBottomColor]),
          words: links.every((a) => { const s = a.querySelector("small")!; return s.checkVisibility() && box(s).height < 25 && parseFloat(look(s).fontSize) >= 14; }),
          gap: button ? Math.round(box(links[0]!).left - box(button).right) : null,
        };
      });
      (seen[width] ??= []).push(menu);
      assert.equal(words, width >= 600, `${path} at ${width}: the descriptions show in full wherever they fit on one line`);
      if (gap !== null && width < 1280) assert.ok((await page.locator(".pmb").boundingBox())!.width >= 32, `${path} at ${width}: the pause icon is easy to press`);
      if (gap !== null && width > 900) assert.ok(gap >= 14 && gap <= 20, `${path} at ${width}: the button is ${gap} from the menu`);
    }
  }
  for (const [width, menus] of Object.entries(seen)) assert.equal(new Set(menus).size, 1, `at ${width}: ${[...new Set(menus)].join(" or ")}`);
  await page.context().close();
});

test("In a low, narrow window Replay keeps clear of the menu", async () => {
  for (const view of [{ width: 600, height: 640 }, { width: 700, height: 800 }, { width: 834, height: 685 }, { width: 900, height: 600 }]) {
    const page = await radar(view);
    const gap = await page.evaluate(() => {
      const button = [...document.querySelectorAll("button")].find((b) => b.checkVisibility() && /^Replay/.test(b.textContent!))!;
      return button.getBoundingClientRect().top - Math.max(...[...document.querySelectorAll("header nav a")].map((a) => a.getBoundingClientRect().bottom));
    });
    assert.ok(gap >= 10, `${view.width} by ${view.height}: ${gap}`);
    await page.context().close();
  }
});

test("The radar opening draws its stars and rings in one picture, and Ping always has both eyes and its dot", async () => {
  const page = await open("/radar");
  await page.locator(".op.a2:not(.end)").waitFor({ timeout: 14000 });
  await page.waitForTimeout(600);
  const seen = await page.evaluate(() => {
    const el = document.querySelector<HTMLCanvasElement>(".swc")!, all = el.getContext("2d")!.getImageData(0, 0, el.width, el.height).data;
    let drawn = 0;
    for (let i = 3; i < all.length; i += 4) if (all[i]) drawn++;
    const ping = document.querySelector(".pg0")!;
    return { drawn, fits: el.clientWidth <= innerWidth && el.clientHeight <= innerHeight, layers: document.querySelectorAll(".sg, .pul").length, moving: ping.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length, eyes: [...ping.querySelectorAll(".pe ellipse, .pd")].map((e) => e.getBoundingClientRect().height > 10) };
  });
  assert.ok(seen.drawn > 1000 && seen.fits, JSON.stringify(seen));
  assert.deepEqual([seen.layers, seen.moving, seen.eyes], [0, 0, [true, true, true]]);
  await page.locator(".op.end").waitFor({ timeout: 8000 });
  assert.equal(await page.locator(".swc").count(), 0);
  await page.context().close();
});

test("No name on the signal chart covers another dot, whichever signal is chosen, at every width", async () => {
  for (const [width, height] of [[390, 844], [720, 900], [834, 1112], [1024, 768], [1366, 768]] as const) {
    const page = await open("/signals", { view: { width, height } });
    const skip = page.getByRole("button", { name: "Skip the opening" });
    if (await skip.count()) await skip.click().catch(() => {});
    await page.waitForTimeout(1800);
    const covered = await page.evaluate(async () => {
      const bad: string[] = [], dots = [...document.querySelectorAll<HTMLElement>(".sd")];
      for (const chosen of dots) {
        chosen.click();
        await new Promise((done) => setTimeout(done, 450));
        const name = chosen.querySelector("span")!.getBoundingClientRect();
        for (const other of document.querySelectorAll(".sd, .grp")) {
          const r = (other.querySelector("i") ?? other).getBoundingClientRect();
          if (other !== chosen && name.left < r.right - 3 && r.left < name.right - 3 && name.top < r.bottom - 3 && r.top < name.bottom - 3) bad.push(`${chosen.textContent} covers ${other.textContent}`);
        }
      }
      return bad;
    });
    assert.deepEqual(covered, [], `${width} wide`);
    await page.context().close();
  }
});

test("A future month's question covers the whole radar, with nothing left showing or in reach under it", async () => {
  for (const [width, height] of [[390, 844], [834, 685], [1024, 768], [1366, 768], [1440, 900]] as const) {
    const page = await open("/radar", { view: { width, height } });
    const skip = page.getByRole("button", { name: "Skip the opening" });
    if (await skip.count()) await skip.click().catch(() => {});
    const month = page.getByRole("slider", { name: "Month" }), last = Number(await month.getAttribute("max"));
    await month.fill(String(last));
    await page.locator(".asks").waitFor();
    await page.waitForTimeout(900);
    const seen = await page.evaluate(() => {
      const panel = document.querySelector(".tzr")!.getBoundingClientRect(), side = document.querySelector(".rgt")!.getBoundingClientRect();
      return { left: [...document.querySelectorAll(".rd button, .rd text")].filter((e) => getComputedStyle(e).visibility !== "hidden" && e.getBoundingClientRect().width).length, fills: Math.abs(panel.left - side.left) < 1 && Math.abs(panel.right - side.right) < 1 && panel.right <= innerWidth };
    });
    assert.deepEqual(seen, { left: 0, fills: true }, `${width} wide`);
    await page.getByRole("button", { name: "Back to today’s radar" }).click();
    await page.waitForTimeout(900);
    assert.equal(await page.locator(".asks").count(), 0);
    assert.ok(await page.locator(".rd .dt").first().isVisible(), `${width} wide: the dots come back`);
    await page.context().close();
  }
});

test("Pause motion stops everything that loops, carries to the next page, and can be undone", async () => {
  const page = await radar();
  await page.waitForTimeout(400);
  const running = () => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getComputedTiming().iterations === Infinity).length);
  assert.ok((await running()) > 0);
  await page.getByRole("button", { name: "Pause motion" }).focus();
  await page.keyboard.press("Enter");
  assert.equal(await running(), 0);
  await page.goto(page.url().replace("/radar", "/signals"));
  await page.getByRole("button", { name: "Resume motion" }).waitFor();
  assert.equal(await running(), 0);
  await page.getByRole("button", { name: "Resume motion" }).click();
  assert.ok((await running()) > 0);
  await page.context().close();
});

test("The timeline waits for Start, tells the story beside it, and leaves the side panel alone", async () => {
  const page = await radar();
  assert.equal(await page.getByText("What happened").count(), 0);
  await page.locator(".lb").first().click();
  const panel = await page.locator(".thm").innerText();
  await page.getByRole("button", { name: "Start the timeline" }).click();
  await page.getByText("What happened").waitFor();
  assert.equal(await page.locator(".thm").innerText(), panel);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.locator(".mb").last().click();
  assert.equal(await page.locator('.tzr[aria-hidden="false"]').count(), 1, "a month ahead covers the radar with its question");
  await page.getByRole("button", { name: "Back to today’s radar" }).click();
  assert.equal(await page.locator('.tzr[aria-hidden="false"]').count(), 0);
  await page.context().close();
});

test("A past month shows the dots where they were, today brings them back, and a theme without enough signals has no dot", async () => {
  const page = await radar();
  const today = await places(page);
  assert.equal(today.length, 5);
  assert.equal(await page.locator(".lb", { hasText: "Too early to say" }).count(), 1);
  await page.locator(".mb").first().click();
  const before = await places(page);
  assert.equal(before.filter((place, n) => place !== today[n]).length, 3, "the sample moved three themes after October");
  await page.locator('.mb:not(.tz)').last().click();
  assert.deepEqual(await places(page), today);
  await page.context().close();
});

test("The radar's help opens by keyboard and Escape closes it", async () => {
  const page = await radar();
  await page.getByRole("button", { name: "How to read it" }).focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("dialog[open]").count(), 1);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("dialog[open]").count(), 0);
  await page.context().close();
});

test("The radar page has no accessibility faults, on both sizes, with a theme and a coming month open", async () => {
  for (const view of [SMALL_LAPTOP, PHONE]) {
    const page = await radar(view);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload({ waitUntil: "networkidle" }); // cards that fade in while scrolling are judged when they are fully shown
    await page.waitForTimeout(1700);
    const check = async (state: string) => {
      const { violations } = await new AxeBuilder({ page }).analyze();
      assert.deepEqual(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`), [], state);
    };
    await check("first view");
    await page.locator("details").evaluateAll((all) => all.forEach((d) => ((d as HTMLDetailsElement).open = true)));
    if (view === PHONE) await page.locator("select").selectOption({ index: 1 }); else await page.locator(".lb").first().click();
    await check("theme open");
    // On a phone the month buttons appear only once the timeline is running, so the slider does it
    if (view === PHONE) await page.locator(".tri input").press("ArrowLeft"); else await page.getByRole("button", { name: "Previous month" }).click();
    await page.waitForTimeout(900);
    await check("a past month");
    await page.context().close();
  }
});

test("Without JavaScript the radar still shows today's finished picture", async () => {
  const page = await open("/radar", { scripts: false });
  assert.equal((await places(page)).length, 5);
  await page.context().close();
});

test("Before any theme exists the radar says so", async () => {
  const page = await open("/radar", { site: "empty" });
  await page.getByText("No theme has been added yet.").waitFor();
  await page.context().close();
});

// Signals
const signals = async (view = SMALL_LAPTOP, path = "/signals", site: Site = "sample") => {
  const page = await open(path, { view, site });
  const skip = page.getByRole("button", { name: "Skip the opening" });
  if (await skip.count()) await skip.click();
  await page.locator(".op1.end").waitFor();
  return page;
};
const rows = (page: Page) => page.locator(".rw").count();

for (const [name, view] of [["a wide window", { width: 1440, height: 820 }], ["a short laptop", SHORT_LAPTOP], ["a short phone", SHORT_PHONE]] as const) test(`The signal chart fits one screen on ${name}`, async () => {
  const page = await signals(view);
  const seen = await page.evaluate(() => ({ height: document.querySelector(".op1")!.getBoundingClientRect().height, over: document.documentElement.scrollWidth - innerWidth }));
  assert.ok(seen.height <= view.height + 1, `the first view is ${seen.height} high`);
  assert.ok(seen.over <= 0, "the page is wider than the screen");
  await page.context().close();
});

test("No page scrolls sideways on the narrowest phone", async () => {
  for (const path of ["/radar", "/themes/TH-0005", "/themes/TH-0002", "/signals", "/skills", "/ideas", ...[1, 2, 3, 4, 5, 6, 7].map((n) => `/ideas?step=${n}`)]) {
    const page = await open(path, { view: { width: 360, height: 640 } });
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, path);
    await page.context().close();
  }
});

test("A dot and its row point at each other, and an opened signal shows both sides of its evidence", async () => {
  const page = await signals();
  await page.getByRole("button", { name: "All time" }).click();
  const dot = page.locator(".sd").nth(2);
  await dot.click();
  const name = await dot.locator("span").innerText();
  assert.equal(await page.locator(".c2 h3").innerText(), name);
  assert.match(await page.locator(".rw.sel").innerText(), new RegExp(name));
  await page.locator(".rw:not(.sel) .rh").first().click();
  const row = page.locator(".rw.sel");
  for (const words of ["What happened", "For", "Against", "RICE score", "Need score"]) await row.getByText(words, { exact: true }).waitFor();
  assert.equal(await page.locator('.sd[aria-pressed="true"] span').innerText(), await row.locator(".rh strong").innerText());
  await page.context().close();
});

test("Filters dim dots, say how many signals remain, and offer a way back when nothing matches", async () => {
  const page = await signals();
  await page.getByRole("button", { name: "All time" }).click();
  const every = await rows(page);
  assert.ok(await page.getByText("Not judged yet", { exact: true }).count(), "unrated signals stay in the list");
  await page.getByLabel("Kind", { exact: true }).selectOption("rule");
  const some = await rows(page);
  assert.ok(some > 0 && some < every);
  await page.getByText(`Showing ${some} of ${every}`).waitFor();
  assert.ok(await page.locator(".sd.dim").count());
  await page.getByRole("button", { name: /More filters/ }).click();
  await page.getByLabel("Type of signal").selectOption("Open source");
  await page.getByText("No signals match.").waitFor();
  await page.getByRole("button", { name: /Clear all/ }).click();
  assert.equal(await rows(page), every);
  await page.context().close();
});

test("A theme on the radar leads to its signals", async () => {
  const page = await radar();
  await page.locator(".lb").first().click();
  await page.getByRole("link", { name: "See its signals" }).click();
  await page.waitForURL(/signals\?theme=/);
  assert.notEqual(await page.getByLabel("Theme", { exact: true }).inputValue(), "");
  assert.equal(await page.getByRole("button", { name: "Skip the opening" }).count(), 0);
  await page.context().close();
});

test("The address keeps the filters and the open signal, so a reload or a shared link shows the same page", async () => {
  const page = await signals();
  await page.getByLabel("Kind", { exact: true }).selectOption("rule");
  await page.getByRole("button", { name: "All time" }).click();
  await page.locator(".rw:visible .rh").first().click();
  const count = await rows(page), name = await page.locator(".rw.sel .rh strong").innerText();
  await page.waitForFunction(() => /kind=rule/.test(location.search) && /signal=/.test(location.search));
  await page.reload();
  assert.equal(await page.getByLabel("Kind", { exact: true }).inputValue(), "rule");
  assert.equal(await page.locator(".rw.sel .rh strong").innerText(), name);
  assert.equal(await rows(page), count);
  await page.getByRole("button", { name: /Clear all/ }).click();
  await page.waitForFunction(() => !/kind=/.test(location.search));
  await page.context().close();
});

test("The reader chosen on the radar stays in its address", async () => {
  const page = await radar();
  await page.getByRole("button", { name: "I’m a student", exact: true }).click();
  await page.waitForURL(/role=student/);
  await page.reload();
  assert.equal(await page.getByRole("button", { name: "I’m a student", exact: true }).getAttribute("aria-pressed"), "true");
  await page.context().close();
});

test("The Signals page has no accessibility faults, on both sizes, with a signal open", async () => {
  for (const view of [SMALL_LAPTOP, PHONE]) {
    const page = await signals(view);
    await page.getByRole("button", { name: "All time" }).click();
    await page.getByRole("button", { name: /More filters/ }).click();
    await page.locator(".rh").first().click();
    await page.waitForTimeout(1700);
    const { violations } = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`), []);
    await page.context().close();
  }
});

test("A signal is saved with its star, sorted by a category, found in the list, removed and put back", async () => {
  const page = await signals();
  const list = page.locator("#saved"), row = page.locator(".rw:visible").first(), star = row.locator(".rl1 > .mk");
  const name = await row.locator(".rh strong").innerText(), before = await page.locator(".lgd").innerText(), dots = await page.locator(".sd").count();
  await list.getByText("Nothing saved yet.").waitFor();
  await star.focus();
  await page.keyboard.press("Enter");
  assert.deepEqual([await star.getAttribute("aria-pressed"), await star.getAttribute("aria-label")], ["true", `Saved: ${name}`]);
  await list.getByRole("heading", { name: "Interesting" }).waitFor();
  const why = row.getByRole("group");
  await why.getByRole("button", { name: "Not for me" }).press("Enter");
  assert.equal(await why.count(), 0, "choosing a category closes the question");
  assert.equal(await star.evaluate((e) => e === document.activeElement), true, "the keyboard goes back to the star");
  assert.equal(await star.getAttribute("aria-label"), `Not for me: ${name}`);
  assert.deepEqual([await page.locator(".lgd").innerText(), await page.locator(".sd").count()], [before, dots], "a category changes no level, count or dot");
  await star.click();
  await why.getByRole("button", { name: "Not for me" }).click();
  assert.equal(await star.innerText(), "Saved", "the same category again goes back to Interesting");
  await why.getByRole("button", { name: "Big idea" }).click();
  await page.getByRole("link", { name: "See your saved signals (1)" }).waitFor();
  await page.waitForTimeout(1700); // the opening has faded
  const { violations } = await new AxeBuilder({ page }).analyze();
  assert.deepEqual(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`), []);
  await list.getByRole("button", { name: `Remove: ${name}` }).press("Enter");
  assert.equal(await star.innerText(), "Save");
  await page.keyboard.press("Enter"); // the keyboard is on Undo
  await list.getByRole("heading", { name: "Big idea" }).waitFor();
  await star.click();
  await row.getByRole("button", { name: "Take it off my list" }).click();
  await list.getByText("Nothing saved yet.").waitFor();
  await row.getByRole("button", { name: "Undo" }).click();
  assert.equal(await star.innerText(), "Big idea");
  await list.getByRole("button", { name: `Remove: ${name}` }).click();
  await page.waitForLoadState("networkidle");
  await page.context().close();
});

test("Go to signal opens a saved signal from behind a filter and from another month", async () => {
  const page = await signals();
  await page.getByRole("button", { name: "All time" }).click();
  const every = await page.locator(".rw").evaluateAll((all) => all.map((e) => e.id));
  await page.locator(".rl").getByRole("button").first().click();
  const now = await page.locator(".rw").evaluateAll((all) => all.map((e) => e.id)), older = every.find((id) => !now.includes(id))!;
  assert.ok(older, "the sample has an older signal");
  await page.getByRole("button", { name: "All time" }).click();
  await page.locator(".mre").evaluateAll((all) => all.forEach((d) => ((d as HTMLDetailsElement).open = true)));
  await page.locator(`#save-${older}`).click();
  await page.locator(".rl").getByRole("button").first().click();
  const go = page.locator("#saved").getByRole("link", { name: /Go to signal/ });
  assert.match((await go.getAttribute("href"))!, new RegExp(`/signals\\?signal=${older}$`));
  await go.click();
  await page.locator(`#${older} .bd`).waitFor();
  const kind = page.getByLabel("Kind", { exact: true });
  for (const k of ["rule", "risk", "opportunity"]) { await kind.selectOption(k); if (!(await page.locator(`#${older}`).count())) break; }
  assert.equal(await page.locator(`#${older}`).count(), 0, "a filter hides it");
  await go.click();
  await page.locator(`#${older} .bd`).waitFor();
  assert.equal(await kind.inputValue(), "");
  await page.waitForFunction((id) => { const top = document.getElementById(id)!.getBoundingClientRect().top; return top >= -1 && top < innerHeight / 2; }, older);
  await page.locator("#saved").getByRole("button", { name: /^Remove/ }).click();
  await page.waitForLoadState("networkidle");
  await page.context().close();
});

test("The saved list is the same in a second browser, a failed save is put back, and a stranger cannot change it", async () => {
  const page = await signals();
  const row = page.locator(".rw:visible").nth(1), star = row.locator(".rl1 > .mk"), name = await row.locator(".rh strong").innerText();
  const asked = page.waitForRequest((r) => r.method() === "POST");
  await star.click();
  const sent = await asked;
  await row.getByRole("button", { name: "Supporting evidence" }).click();
  await page.waitForLoadState("networkidle");
  const other = await signals(PHONE), list = other.locator("#saved");
  assert.equal(await list.locator("li").count(), 1);
  assert.match(await list.locator(".svg1").innerText(), new RegExp(`^Supporting evidence[^]*${name}`));

  // The same request without a sign-in, asking for a different category
  const { cookie: _, ...headers } = await sent.allHeaders();
  const refused = await fetch(sent.url(), { method: "POST", redirect: "manual", headers: Object.fromEntries(Object.entries(headers).filter(([k]) => !/^(:|host|content-length|connection)/.test(k))), body: sent.postData()!.replace("star", "no") });
  assert.equal(refused.status, 303);
  assert.match(refused.headers.get("location")!, /sign-in/);

  await page.route("**/signals**", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await page.locator("#saved").getByRole("button", { name: `Remove: ${name}` }).click();
  await page.getByText("That change was not kept, so we put it back.").waitFor();
  assert.equal(await star.innerText(), "Supporting evidence");
  await page.context().close();

  await other.reload();
  assert.equal(await list.locator("li").count(), 1);
  await list.getByRole("button", { name: `Remove: ${name}` }).click();
  await other.waitForLoadState("networkidle");
  await other.reload();
  await list.getByText("Nothing saved yet.").waitFor();
  await other.context().close();
});

test("Signals works without JavaScript and before there is anything to show", async () => {
  const still = await open("/signals", { scripts: false });
  assert.ok(await rows(still));
  await still.context().close();
  const empty = await open("/signals", { site: "empty" });
  await empty.getByText("No signals yet.").first().waitFor();
  await empty.context().close();
});

// Ideas
for (const [name, view] of [["a wide window", { width: 1440, height: 820 }], ["a short laptop", SHORT_LAPTOP]] as const) test(`The Ideas opening and its steps each fit one screen on ${name}`, async () => {
  const page = await open("/ideas", { view });
  const high = () => page.evaluate(() => document.querySelector(".op1")!.getBoundingClientRect().height);
  assert.ok((await high()) <= view.height + 1);
  await page.getByRole("button", { name: "Skip the opening" }).click();
  await page.getByRole("button", { name: "Start the walkthrough" }).click();
  for (let n = 1; n <= 6; n++) {
    await page.locator('.stp [aria-current="step"] b', { hasText: String(n) }).waitFor();
    if (n !== 3) assert.ok((await high()) <= view.height + 1, `step ${n} is ${await high()} high`); // step 3 shows every idea, so it scrolls
    if (n === 3) await keep(page, "Newcomers first");
    if (n === 5) await keep(page, "Newcomers first");
    await page.getByRole("button", { name: /^Next: / }).click();
  }
  await page.getByRole("heading", { name: "Try your own" }).waitFor();
  await page.context().close();
});

test("The visitor chooses: nothing is chosen in advance, and each step shows only what was kept", async () => {
  const page = await open("/ideas?step=1");
  const next = page.getByRole("button", { name: /^Next: / }), step = (n: number) => page.getByRole("button", { name: new RegExp(`^Step ${n} `) }).click();
  const names = (q: string) => page.locator(q).allInnerTexts();
  await page.getByRole("button", { name: /Claims automation/ }).click();
  await next.click();
  await page.getByRole("button", { name: /Best and worst/ }).click();
  await page.locator(".pn").getByText("Claims adviser", { exact: true }).waitFor();
  await next.click();
  assert.equal(await page.locator(".opt").count(), 15);
  assert.equal(await page.locator('.opt [aria-pressed="true"]').count(), 0);
  assert.ok(await next.isDisabled());
  await page.getByText("Choose at least one idea to go on.").waitFor();
  for (const n of [4, 5, 6]) { await step(n); await page.getByText("You have no ideas yet.").waitFor(); }
  assert.equal(await page.getByText("Choose an idea to open its brief.").count(), 0);
  await page.getByRole("button", { name: "Go back and choose some" }).click();
  // By keyboard, and a second press lets an idea go.
  await page.getByRole("button", { name: /^Local buying guide/ }).focus();
  await page.keyboard.press("Enter"); await page.keyboard.press("Space");
  assert.equal(await page.locator(".opt.kp").count(), 0);
  for (const name of ["Newcomers first", "Decision register", "Customer map 2"]) await keep(page, name);
  await next.click();
  await page.locator(".uns").getByText("Customer map 2").waitFor();
  assert.equal(await page.locator(".r4 .i4 strong").count(), 2);
  await next.click();
  assert.equal(await page.locator(".chs button").count(), 3);
  assert.equal(await page.locator('.chs [aria-pressed="true"]').count(), 0);
  assert.ok(await next.isDisabled());
  await keep(page, "Customer map 2"); await keep(page, "Newcomers first");
  await next.click();
  assert.deepEqual(await names(".f6 h3"), ["Newcomers first", "Customer map 2"]);
  await page.locator(".f6", { hasText: "Customer map 2" }).getByText("Score not checked yet").waitFor();
  await step(3); await keep(page, "Newcomers first"); await step(6);
  assert.deepEqual(await names(".f6 h3"), ["Customer map 2"]);
  await step(3); await keep(page, "Newcomers first"); await step(5);
  assert.equal(await page.locator('.chs [aria-pressed="true"]').count(), 1, "an idea chosen again starts unticked");
  await page.context().close();
});

/** Presses the button that keeps an idea, or lets it go. */
async function keep(page: Awaited<ReturnType<typeof open>>, name: string) { await page.locator(".sb").getByRole("button", { name: new RegExp(`^${name}`) }).click(); }

test("Choosing an idea opens its brief, and both ways back keep the visitor's choices", async () => {
  const page = await open("/ideas?step=3");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const names = ["Newcomers first", "Value check"];
  for (const name of names) await keep(page, name);
  await page.getByRole("button", { name: /^Step 5/ }).click();
  for (const name of names) await keep(page, name);
  await page.getByRole("button", { name: /^Next: / }).click();
  await page.getByRole("button", { name: "Choose this idea: Newcomers first" }).click();
  for (const name of ["Business value", "Who has seen results", "How to make it worth it", "Areas to look into", "Tools to look into", "Words to search", "Start here", "Talk about it"]) await page.getByRole("heading", { name }).waitFor();
  await page.getByRole("button", { name: "Copy this brief" }).click();
  await page.getByRole("button", { name: "Copied" }).waitFor();
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^Newcomers first\n[^]+Told by the seller\) https:\/\/research\.example\.com\/news/);
  await page.goBack();
  assert.deepEqual(await page.locator(".f6 h3").allInnerTexts(), names);
  await page.getByRole("button", { name: "Choose this idea: Value check" }).click();
  await page.getByText("This brief is not researched yet.").waitFor();
  await page.getByRole("button", { name: "Back to your ideas" }).click();
  await page.locator(".f6").first().waitFor();
  assert.equal(await page.evaluate(() => document.activeElement!.getAttribute("aria-label")), "Choose this idea: Value check");
  await page.context().close();
});

test("A visitor can walk their own ideas and ours to the end, copy them, and nothing is sent or saved", async () => {
  const page = await open("/ideas?step=3");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const sent: string[] = [];
  page.on("request", (r) => { if (r.method() !== "GET") sent.push(r.url()); });
  const press = (name: string) => page.locator(".sb").getByRole("button", { name, exact: true }).click();
  const on = (name: string) => page.locator(".sb").getByRole("button", { name, exact: true }).getAttribute("aria-pressed");
  const next = (name: string) => page.locator(".bk").getByRole("button", { name, exact: true }).click();
  const panel = () => page.getByLabel("Your ideas so far").inputValue();
  await keep(page, "Newcomers first");
  await page.getByRole("button", { name: /^Step 5/ }).click(); await keep(page, "Newcomers first");
  await page.getByRole("button", { name: /^Step 7/ }).click();
  await page.getByLabel("Search the signals").fill("claims");
  await page.locator(".sgl button").first().click();
  await press("Who loses if"); await press("nobody checks the results?"); await next("Next: Place");
  await press("New Zealand"); await page.getByLabel("Your industry: your answer").fill("Farming"); assert.equal(await on("Farming"), "true"); await next("Next: Four ways");
  await press("Small firms"); await press("Check it is right"); await press("A plain guide for farming in New Zealand"); await next("Next: Choose");
  assert.equal(await page.locator(".crd .opt").count(), 3);
  assert.equal(await page.locator('.crd [aria-pressed="true"]').count(), 0, "nothing is ticked in advance");
  await next("Next: Shape"); await page.getByText("You have not kept any ideas yet.").waitFor(); await press("Go to “Choose”");
  await press("Add"); await page.getByText("Write your idea first.").waitFor();
  const typed = "<b>Mine</b> & yours";
  await page.getByLabel("Write another idea").fill(typed); await page.keyboard.press("Enter");
  assert.equal(await page.locator('.crd [aria-pressed="true"]').count(), 1, "a typed idea starts kept");
  assert.equal(await page.locator(".crd strong").getByText(typed, { exact: true }).count(), 1);
  await keep(page, "Newcomers first"); await next("Next: Shape");
  await page.getByRole("heading", { name: typed }).waitFor();
  await press("Track"); await press("Dashboard Good fit"); await next("Next idea");
  await page.getByRole("heading", { name: "Newcomers first" }).waitFor();
  assert.equal(await page.locator('.fg [aria-pressed="true"]').count(), 0, "ours starts unanswered");
  await page.getByLabel("The form: your answer").fill("A short film"); await next("Next: Time");
  await press("Several weeks"); await press("Within 3 months"); await page.locator(".bx7").getByText("Tight").waitFor(); await next("Next idea");
  await page.getByText(/^For information, our view: .+ You decide\.$/).waitFor();
  assert.equal(await page.locator('.fg [aria-pressed="true"]').count(), 0);
  await next("Next: Proof");
  await press("Low"); await next("Next idea"); await press("High");
  assert.match(await panel(), /IDEA 1: Newcomers first[^]+IDEA 2: <b>Mine/);
  await press("High"); assert.equal(await on("High"), "false"); await press("High");
  await press(typed); await press("Start with this idea");
  assert.equal(await page.locator(".bk .bt").count(), 1);
  await press("Copy my ideas");
  await page.getByRole("button", { name: "Copied" }).waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  for (const line of ["Question: Who loses if nobody checks the results?", "Industry: Farming", `IDEA 1 (start with this): ${typed}`, "Form: Dashboard", "Tight: The news may move on before it is ready.", "IDEA 2: Newcomers first", "Form: A short film", "Value: High"]) assert.ok(copied.includes(line), line);
  // Letting an idea go in the walkthrough lets it go here too, and its tick does not come back by itself.
  await page.getByRole("button", { name: /^Step 5/ }).click(); await keep(page, "Newcomers first"); await keep(page, "Newcomers first");
  await page.getByRole("button", { name: /^Step 7/ }).click();
  assert.doesNotMatch(await panel(), /Newcomers first/);
  await press("4. Choose"); await press(`Remove this idea: ${typed}`);
  assert.doesNotMatch(await panel(), /IDEA/);
  assert.deepEqual(sent, []);
  assert.ok(!(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).includes("Mine"));
  await page.context().close();
});

test("The Ideas page has no accessibility faults in any step, on both sizes", async () => {
  for (const view of [SMALL_LAPTOP, PHONE]) for (let n = 0; n <= 8; n++) { // 8 is an open brief
    const page = await open(`/ideas?step=${n < 3 || n === 7 ? n : 3}`, { view });
    if (!n) await page.getByRole("button", { name: "Skip the opening" }).click();
    if (n > 2 && n !== 7) for (const name of ["Newcomers first", "Customer map 2"]) await keep(page, name);
    if (n > 3 && n !== 7) await page.getByRole("button", { name: new RegExp(`^Step ${n > 4 ? 5 : 4}`) }).click();
    if (n > 4 && n !== 7) await keep(page, "Newcomers first");
    if (n === 6 || n === 8) await page.getByRole("button", { name: /^Step 6/ }).click();
    if (n === 8) await page.getByRole("button", { name: /^Choose this idea/ }).click();
    await page.waitForTimeout(2100);
    const { violations } = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(violations.map((v) => `step ${n}, ${view.width}: ${v.id}: ${v.nodes.map((x) => x.target).join(" ")}`), []);
    await page.context().close();
  }
});

test("Every part of Try your own has no accessibility faults and never scrolls sideways, on both sizes", async () => {
  for (const view of [SMALL_LAPTOP, PHONE]) {
    const page = await open("/ideas?step=3", { view });
    await keep(page, "Newcomers first"); await page.getByRole("button", { name: /^Step 5/ }).click(); await keep(page, "Newcomers first"); await page.getByRole("button", { name: /^Step 7/ }).click();
    const part = (n: number) => page.locator(".sub button").nth(n).click();
    await part(3); await page.getByLabel("Write another idea").fill(`Long${"word".repeat(40)}`); await page.keyboard.press("Enter"); await keep(page, "Newcomers first");
    for (let n = 0; n < 7; n++) {
      await part(n);
      if (n === 5) for (const name of ["Under a week", "Later, or no date"]) await page.getByRole("button", { name, exact: true }).click();
      await page.waitForTimeout(700);
      const { violations } = await new AxeBuilder({ page }).analyze();
      assert.deepEqual(violations.map((v) => `part ${n + 1}, ${view.width}: ${v.id}: ${v.nodes.map((x) => x.target).join(" ")}`), []);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `part ${n + 1} scrolls sideways at ${view.width}`);
    }
    await page.context().close();
  }
});

test("Ideas works without JavaScript and before there is anything to show", async () => {
  const still = await open("/ideas?step=3", { scripts: false });
  assert.equal(await still.locator(".opt").count(), 15);
  await still.context().close();
  const empty = await open("/ideas", { site: "empty" });
  await empty.getByText("No ideas yet.").waitFor();
  await empty.context().close();
});

test("Skills fills the window, and one path plays at a time from a human skill to a technical one", async () => {
  for (const view of [{ width: 1440, height: 820 }, { width: 1366, height: 650 }, { width: 390, height: 760 }]) {
    const page = await open("/skills", { view });
    assert.equal(Math.round(await page.locator(".op1").evaluate((e) => e.getBoundingClientRect().height)), view.height);
    await page.context().close();
  }
  const page = await open("/skills");
  assert.deepEqual(await page.locator("main h2:visible").allInnerTexts(), ["Human skills", "AI and people", "Technical skills", "Certifications"]);
  await page.getByRole("button", { name: "Skip the opening" }).click();
  await page.locator(".pbt:visible").getByText("Path 1 of 5").waitFor();
  assert.equal(await page.locator(".nn.on").count(), 1);
  await page.waitForTimeout(4200);
  assert.deepEqual(await page.locator(".nn.on").allInnerTexts(), ["Judgment and ethics", "Example rules", "Keep good records"]);
  assert.equal(await page.locator(".lk.on").count(), 3);
  await page.locator(".pbt:visible").getByText("Path 2 of 5").waitFor(); // it moves on by itself
  await page.getByRole("button", { name: "Pause paths", exact: true }).click();
  await page.waitForTimeout(4500);
  assert.match(await page.locator(".pbt:visible").innerText(), /Path 2 of 5/);
  await page.getByRole("button", { name: "Next path" }).click();
  await page.locator(".pbt:visible").getByText("Path 3 of 5").waitFor();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.locator(".pbt:visible").getByText("Path 2 of 5").waitFor();
  await page.context().close();
});

test("Choosing a skill or a theme shows only its paths, and a skill nothing stresses says so", async () => {
  const page = await open("/skills");
  await page.getByRole("button", { name: "Skip the opening" }).click();
  const press = (name: string) => page.locator(".mpx").getByRole("button", { name, exact: true }).click();
  await press("Example service");
  await page.locator(".pbt:visible").getByText("Path 1 of 2").waitFor();
  assert.ok(await page.locator(".nn.dm").count() > 5);
  await press("Creativity");
  await page.locator(".pbt:visible").getByText("Creativity helps in any job. No signal stresses it yet, so it has no path.").waitFor();
  await page.getByRole("button", { name: "Show every path" }).click();
  await page.locator(".pbt:visible").getByText("Path 1 of 5").waitFor();
  await page.context().close();
});

test("With less movement asked for, or no JavaScript, a whole path shows at once and stands still", async () => {
  const page = await open("/skills");
  await page.evaluate(() => sessionStorage.clear());
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  const shown = () => page.locator(".nn.on").allInnerTexts();
  const before = await shown();
  assert.equal(before.length, 3);
  await page.waitForTimeout(6000);
  assert.deepEqual(await shown(), before);
  await page.context().close();
  const still = await open("/skills", { scripts: false });
  assert.match(await still.locator("main").innerText(), /Plan the handover/);
  await still.context().close();
  const empty = await open("/skills", { site: "empty" });
  await empty.getByText("No skills yet.").waitFor();
  await empty.context().close();
});

test("Skills shows its evidence, its limits and only the certifications that can be taken", async () => {
  const page = await open("/skills");
  const text = await page.locator("main").innerText();
  for (const part of ["Stressed by this month\u2019s signals", "People can miss AI\u2019s mistakes too", "Only for some people", "Last checked", "Evidence: early"]) assert.ok(text.includes(part), part);
  assert.ok(!text.includes("Example Closed Exam"));
  await page.context().close();
});

test("The Skills page has no accessibility faults, on both sizes", async () => {
  for (const view of [SMALL_LAPTOP, PHONE]) {
    const page = await open("/skills", { view });
    await page.getByRole("button", { name: "Skip the opening" }).click();
    await page.locator("details").evaluateAll((all) => all.forEach((d) => ((d as HTMLDetailsElement).open = true)));
    await page.waitForTimeout(2100);
    const { violations } = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(violations.map((v) => `${view.width}: ${v.id}: ${v.nodes.map((x) => x.target).join(" ")}`), []);
    await page.context().close();
  }
});

const PARTS = ["Why this is a theme", "Impact", "Evidence", "Our prediction, not happened yet"];

test("The radar opens a theme's full story, which fills the window and follows the set order", async () => {
  const page = await radar();
  await page.locator(".lb").first().click();
  const name = await page.locator(".thm h2").innerText();
  await page.getByRole("link", { name: "Read the full story" }).click();
  await page.waitForURL(/themes\/TH-/);
  assert.equal(await page.locator("h1").innerText(), name);
  await page.context().close();
  for (const view of [{ width: 1440, height: 820 }, { width: 1366, height: 650 }, { width: 390, height: 760 }]) for (const id of ["TH-0005", "TH-0002"]) {
    const page = await open(`/themes/${id}`, { view });
    assert.equal(Math.round(await page.locator(".op1").evaluate((e) => e.getBoundingClientRect().height)), view.height, id);
    assert.deepEqual(await page.locator("main h2:visible").allInnerTexts(), [...PARTS, id === "TH-0005" ? "How we got this chance" : "What we have so far"]);
    await page.context().close();
  }
});

test("A theme's prediction shows once, apart from today's figure, and its workings open below", async () => {
  const page = await open("/themes/TH-0005");
  await page.getByRole("button", { name: "Skip the opening" }).click();
  assert.ok(!(await page.locator(".op1").innerText()).includes("%"), "the top panel makes no prediction");
  assert.match(await page.locator(".prd").innerText(), /Today[\s\S]*28\.5%[\s\S]*Our prediction[\s\S]*will use the tool[\s\S]*We give this a 73% chance\./);
  for (const fact of await page.locator(".evd li").all()) { assert.match(await fact.innerText(), /^(Makes|Background)/); assert.ok(await fact.locator('a[href^="https"]').count()); }
  assert.equal(await page.locator(".how .brs").first().isVisible(), false);
  await page.locator(".how summary").click();
  assert.equal(await page.locator("svg.nph g > circle").count(), 3); // October, November and December, and nothing after
  assert.match(await page.locator(".how").innerText(), /Moved it up \d+ points/);
  for (const card of await page.locator(".cd:has(.brs)").all()) assert.deepEqual(await card.locator("dt").allInnerTexts(), ["Who", "When", "Source", "Weak point"]);
  for (const link of await page.locator('main a[href^="http"]').all()) assert.match(await link.innerText(), /\S/);
  await page.getByText("not a statistical margin of error").waitFor();
  await page.context().close();
});

test("A theme with too few signals shows its count, and its stored chance never reaches the browser", async () => {
  const page = await open("/themes/TH-0002");
  await page.getByText("Too early to give a chance. We have 2 of the 5 independent signals we need.").waitFor();
  await page.getByRole("button", { name: "Skip the opening" }).click();
  await page.locator(".how summary").click();
  await page.getByText("Three more independent signals would let us give a first chance.").waitFor();
  assert.ok(!(await page.content()).replace(/left[^\d]{1,8}70%/g, "").includes("70%")); // a shooting star starts 70% across the sky
  assert.ok(!/"percent":\s*70|\\"percent\\":70/.test(await page.content()));
  await page.context().close();
});

test("A theme's page has no accessibility faults, on both sizes, with or without a chance", async () => {
  for (const view of [SMALL_LAPTOP, PHONE]) for (const id of ["TH-0005", "TH-0002"]) {
    const page = await open(`/themes/${id}`, { view });
    await page.getByRole("button", { name: "Skip the opening" }).click();
    await page.locator("details").evaluateAll((all) => all.forEach((d) => ((d as HTMLDetailsElement).open = true)));
    await page.waitForTimeout(2100);
    const { violations } = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(violations.map((v) => `${view.width}: ${v.id}: ${v.nodes.map((x) => x.target).join(" ")}`), []);
    await page.context().close();
  }
});

test("A theme's page works without JavaScript, and an unknown theme is not found", async () => {
  const page = await open("/themes/TH-0005", { scripts: false });
  assert.equal(await page.locator(".op1 .pl").evaluate((e) => getComputedStyle(e).opacity), "1");
  await page.context().close();
  const context = await browser.newContext({ extraHTTPHeaders: { cookie } });
  for (const [site, id] of [["sample", "TH-9999"], ["empty", "TH-0001"]] as const) assert.equal((await context.request.get(`http://localhost:${PORTS[site]}/themes/${id}`)).status(), 404);
  await context.close();
});

test("In a narrow window the radar's filters and months all show, Skills keeps its line, and white cards have no dark glow", async () => {
  const page = await open("/radar", { view: { width: 905, height: 700 } });
  const skip = page.getByRole("button", { name: "Skip the opening" });
  if (await skip.isVisible()) await skip.click();
  await page.waitForTimeout(1500);
  for (const what of [".bar button", ".col"]) for (const box of await page.locator(what).evaluateAll((all) => all.map((e) => e.getBoundingClientRect().right))) assert.ok(box <= 905, `${what} ends at ${box}`);
  assert.ok(await page.locator("#trk").evaluate((e) => e.scrollWidth <= e.clientWidth + 1), "no month is hidden");
  for (const width of [390, 834, 905]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto(new URL("/skills", page.url()).href);
    assert.ok(await page.getByText("What to learn next, and why").isVisible(), `Skills at ${width}`);
  }
  await page.goto(new URL("/desk/sources", page.url()).href);
  assert.equal(await page.locator(".sheet .in").first().evaluate((e) => getComputedStyle(e).textShadow), "none");
  await page.context().close();
});
