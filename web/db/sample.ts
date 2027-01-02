// Made-up data for building and testing the screens. Every organisation, figure and finding here is invented.
// It goes in through the same rules as real data, and its labels come from the real scoring code.
// Never load it into the live database: real records are never deleted, so it could not be taken out again.
import assert from "node:assert/strict";
import { add, addScore, fillEmpty } from "./fill.ts";
import { addIdeas, type NewIdeas, type WayForward } from "./ideas.ts";
import { addOptions, type OptionFile } from "./options.ts";
import { DOES, type Angle, type Brief, type Does, type Effort, type Timing } from "../src/lib/ideas.ts";
import type { Db } from "./migrate.ts";
import { addPageTexts, addTheme, addVersions, updateOutlooks, type NewTheme } from "./radar.ts";
import { addSkills, type NewSkills } from "./skills.ts";
import { addCases, addThemePages, type NewThemePage } from "./themes.ts";
import { addRating, addRatingVersions, type NewRating } from "./rating.ts";

const NUMBERS = [..."12345"].map(Number);

export const loadSample = (db: Db) => fillEmpty(db, fill);

const five = [1, 2, 3, 4, 5].map((n) => `Example origin ${n}`);
const sampleTheme = (area: NewTheme["area"], place: number, short: string, outlook: number, counted = five): NewTheme => ({
  area, place, name: `${short} (made up)`, short, meaning: "A made-up change, for testing the page.", joined: "Example reason for following it.", question: "What would you do about this example?", counted,
  claim: { wording: `By the end of 2027, the made-up measure for ${short} reaches its line.`, plain: "We expect the made-up measure to reach its line.", reading: "The last reading of 2027", threshold: "Example line", by: "Example Research", ends: "2027-12-31", outlook, reasons: "Example reasons." },
});
const THEMES = [
  sampleTheme("people", 1, "Example skills", 0.65), sampleTheme("people", 3, "Example rules", 0.7, five.slice(0, 2)),
  sampleTheme("business", 1, "Example returns", 0.55), sampleTheme("business", 4, "Example service", 0.5),
  sampleTheme("technology", 2, "Example agents", 0.6), sampleTheme("technology", 5, "Example models", 0.3),
];

type Item = {
  name: string; title: string; on: string; org: string; topic: string; news: string; do: string; for: string;
  startUp?: boolean; marker?: string; source: string; region?: string;
  /** Result, proof, scale, durability, repeatability. Without them the item stays "Not scored yet". */
  levels?: number[]; blind?: number[]; figure?: [string, string]; kind?: string; caution?: string; against?: string; status?: string;
};

async function fill(db: Db) {
  const cleared = { clearance: "cleared", cleared_by: "Example Owner", cleared_on: "2026-01-02", basis: "Example written permission" };
  const terms = { terms_url: "https://example.com/terms", terms_checked: "2026-12-01" };
  const sources = [
    { id: "example-research", name: "Example Research papers", publisher: "Example Research", publisher_view: "researcher", url: "https://research.example.com", lane: "open", route: "api", storage_rule: "may_store_text", credit_line: "Data: Example Research, CC BY 4.0", ...terms },
    { id: "example-filings", name: "Example company filings", publisher: "Example Filings Office", publisher_view: "government", url: "https://filings.example.com", lane: "open", route: "api", storage_rule: "may_store_text", ...terms },
    { id: "example-vendor", name: "Example Cloud news", publisher: "Example Cloud", publisher_view: "vendor", url: "https://cloud.example.com", lane: "ask_first", route: "feed", feed_only: true, ...cleared, ...terms },
    { id: "example-start-ups", name: "Example Start-up Daily", publisher: "Example Start-up Daily", publisher_view: "researcher", url: "https://startups.example.com", lane: "ask_first", route: "feed", start_up_source: true, ...cleared, ...terms },
    { id: "example-platform", name: "Example Gateway reports", publisher: "Example Gateway", publisher_view: "vendor", url: "https://gateway.example.com", lane: "ask_first", route: "single_page", found_by: "scout", new_until: "2027-01-31", ...cleared, ...terms },
    { id: "example-firm-a", name: "Northwind Advisory insights", publisher: "Northwind Advisory", publisher_view: "consultant", url: "https://northwind.example.com", lane: "person_only", route: "owner_reads", storage_rule: "notes_only", read_every: "month", reading_order: 1, ...terms },
    { id: "example-firm-b", name: "Fabrikam Partners insights", publisher: "Fabrikam Partners", publisher_view: "consultant", url: "https://fabrikam.example.com", lane: "person_only", route: "owner_reads", storage_rule: "notes_only", link_rule: "home_page_only", read_every: "month", reading_order: 2, ...terms },
  ];
  for (const source of sources) await add(db, "source", source);

  const run = (kind: string, month: string, state = "finished") =>
    add(db, "run", { kind, covers_month: `${month.slice(0, 7)}-01`, started_on: month, cap_cents: 1600, cost_cents: 0, state, step: "publish live" });
  const link = (source: string, slug: string) => (source === "example-firm-b" ? "https://fabrikam.example.com/" : `${sources.find((s) => s.id === source)!.url}/${slug}`);

  let serial = 0;
  const origin = async (source: string, runId: string, title: string, published: string) => {
    const n = ++serial;
    if (source.startsWith("example-firm")) {
      const note = await add(db, "reading_note", { source_id: source, run_id: runId, draft: false, saved_at: published, title, published, what_they_found: "Made-up finding", how_they_know: "Made-up survey", why_it_matters: "Made-up reason" });
      return { reading_note_id: note };
    }
    return { document_id: await add(db, "document", { source_id: source, run_id: runId, title, url: link(source, `d${n}`), published, fingerprint: `sample-${n}`, read_state: "read" }) };
  };
  const evidence = async (item: string, source: string, runId: string, published: string, more: Record<string, unknown>) => {
    const from = await origin(source, runId, "Example document", published);
    return add(db, "evidence", {
      item_id: item, source_id: source, run_id: runId, ...from, supporting_passage: "document_id" in from ? "A made-up passage." : null,
      url: link(source, "evidence"), published, checked: published, direction: "supports", check_result: "passed", proof: source === "example-vendor" ? 1 : 3, ...more,
    });
  };

  const addItem = async (runId: string, i: Item) => {
    const id = await add(db, "item", {
      run_id: runId, short_name: i.name, title: i.title, event_date: i.on, organisation: i.org, topic: i.topic, whats_new: i.news, action: i.do, action_reader: i.for,
      start_up: i.startUp ?? false, capability_marker: i.marker ?? "none", regions: [i.region ?? "global"], listing_checked_at: i.on, first_seen: i.on,
      caution: Boolean(i.caution), caution_reason: i.caution ?? null, last_evidence: i.levels ? i.on : null,
    });
    await add(db, "item_source", { item_id: id, source_id: i.source, url: link(i.source, "news") }, "item_id");
    let scoreId = null;
    if (i.levels) {
      const ids = [await evidence(id, i.source, runId, i.on, { finding: `Made-up finding about ${i.name}`, figure: i.figure?.[0] ?? null, unit: i.figure?.[1] ?? null, sample: "example sample", kind: i.kind ?? "study" })];
      if (i.against) ids.push(await evidence(id, "example-research", runId, i.on, { finding: i.against, kind: "study", direction: "contradicts" }));
      scoreId = await addScore(db, { item: id, run: runId, levels: i.levels, blind: i.blind, evidence: ids });
      const figure = i.figure ? `{{evidence:${ids[0]}.figure}}` : "a small part";
      const texts = {
        finding: `Teams saved ${figure} of their time`, headline: i.title, what_happened: `${i.news} In this made-up example, the change was ${figure}.`,
        why_it_matters: "It shows what a real entry would explain here.", action_consultant: "Ask a client which step takes longest.",
        action_engineer: "Test it on one small task and time it.", action_student: "Learn how the measurement was done.",
      };
      for (const [kind, body] of Object.entries(texts)) await add(db, "text_block", { item_id: id, run_id: runId, kind, body, claims_checked_at: i.on, live_at: i.on });
    }
    await db.query("update tracker.item set status = $2, current_score_id = $3 where id = $1", [id, i.status ?? (i.levels ? "live" : "listed"), scoreId]);
    return id as string;
  };

  const finding = async (source: string, runId: string, published: string, more: Record<string, unknown>) =>
    add(db, "report_finding", { source_id: source, run_id: runId, published, url: link(source, "report"), claims_checked_at: published, live_at: published, about_itself: false, sample: "not stated", ...(await origin(source, runId, "Example report", published)), ...more });

  /** Advice, topic readings, ideas and skills for one month. */
  const writeUp = async (month: string, runId: string, items: string[], findings: string[], withIdeas = true) => {
    await add(db, "issue", { month }, "month");
    const live = { issue_id: month, run_id: runId, claims_checked_at: month, live_at: month };
    const rest = async (column: string, id: number, on: string[]) => {
      for (const one of on) await add(db, "basis", { [column]: id, [one.startsWith("R") ? "report_finding_id" : "item_id"]: one });
    };
    for (const reader of ["consultant", "engineer", "student"]) for (const n of NUMBERS.slice(0, 2)) {
      await rest("advice_id", await add(db, "reader_advice", { ...live, reader, body: `Example advice for a${reader === "engineer" ? "n" : ""} ${reader}: compare two findings before acting.` }), [items[n % items.length]!, findings[n % findings.length]!]);
    }
    const topics = ["enterprise_value", "models_agents", "customer_crm", "software_it", "data_cloud_cost", "trust_regulation", "skills_careers"];
    for (const [n, topic] of topics.entries()) {
      const quiet = topic === "data_cloud_cost";
      const id = await add(db, "topic_reading", { ...live, topic, nothing_new: quiet, where_it_stands: quiet ? "Nothing new this month." : "Example: use is growing faster than proof.", missing_proof: "An independent study over a full year." });
      if (!quiet) await rest("topic_reading_id", id, [items[n % items.length]!]);
    }
    if (withIdeas) for (const [n, kind] of ["start_up", "product", "proposal"].entries()) {
      const id = await add(db, "idea", { ...live, kind, field: n ? "our_domain" : "open_field", title: `Example ${kind.replace("_", "-")} idea`, problem: "Made-up problem.", who_pays: "A made-up buyer.", why_now: "Costs fell.", first_test: "Ask three possible buyers.", proves_it_wrong: "None would pay." });
      await rest("idea_id", id, [items[n % items.length]!]);
    }
    for (const [n, name] of ["Measuring results", "Checking AI output", "Writing test cases"].entries()) {
      const id = await add(db, "skill", { ...live, topic: "skills_careers", name, what_was_found: "Example: teams that measured first did better.", first_step: "Measure one task this week." });
      await rest("skill_id", id, [n === 1 ? findings[0]! : items[n % items.length]!]);
      await add(db, "skill_learning_option", { skill_id: id, learning_option_id: options[n] }, "skill_id");
    }
  };

  const options: number[] = [];
  for (const [name, status, checked] of [["Example Certificate", "open", "2026-12-20"], ["Example Diploma", "retiring", "2026-10-01"], ["Example Exam", "closed", null]]) {
    options.push(await add(db, "learning_option", { name, provider: "Example Academy", url: "https://academy.example.com", status, last_checked: checked }));
  }

  // October 2026 and earlier: the first issue.
  const october = await run("automatic", "2026-10-01");
  const octoberReading = await run("reading", "2026-10-01");
  const early: Item[] = [
    { name: "Helpdesk assistants", title: "Assistants for support teams show steady gains", on: "2026-01-14", org: "Example Research", topic: "customer_crm", news: "A study followed support teams for two years.", do: "Compare it with your own handling time.", for: "consultant", source: "example-research", levels: [2, 4, 3, 2, 2], figure: ["14", "percent"] },
    { name: "Coding helpers", title: "Coding helpers speed up routine work", on: "2026-03-09", org: "Example Cloud", topic: "software_it", news: "A survey asked developers about daily use.", do: "Time one routine task with and without it.", for: "engineer", source: "example-vendor", levels: [2, 3, 3, 2, 2], figure: ["21", "percent"], kind: "survey", against: "A made-up trial found no gain for experts." },
    { name: "Claims automation", title: "An insurer cut the cost of simple claims", on: "2026-04-22", org: "Example Insurance", topic: "enterprise_value", news: "Audited accounts show lower costs for simple claims.", do: "Ask how the saving was measured.", for: "consultant", source: "example-filings", levels: [4, 4, 3, 4, 3], blind: [4, 4, 3, 3, 3], figure: ["8", "percent"], kind: "filing" },
    { name: "Service agent reversal", title: "A retailer brought people back to its service team", on: "2026-05-18", org: "Example Retail", topic: "customer_crm", news: "The retailer changed its plan after complaints.", do: "Plan how people take over hard cases.", for: "consultant", source: "example-filings", levels: [3, 2, 2, 2, 1], figure: ["40", "percent"], kind: "company_result", caution: "The company reversed part of the change." },
    { name: "Agent platform", title: "A large vendor widens its agent platform", on: "2026-07-02", org: "Example Cloud", topic: "models_agents", news: "The platform now covers more kinds of work.", do: "Ask for a customer you can call.", for: "consultant", source: "example-vendor", levels: [1, 1, 3, 1, 1], kind: "vendor_claim", marker: "material" },
    { name: "Finance chat tool", title: "A chat tool for finance teams is announced", on: "2026-08-11", org: "Example Cloud", topic: "enterprise_value", news: "The vendor announced a tool for finance teams.", do: "Wait for a first customer result.", for: "consultant", source: "example-vendor", levels: [0, 1, 1, 0, 0], kind: "vendor_claim" },
    { name: "Factory planning", title: "Planning tool saves time but shows no profit yet", on: "2026-09-15", org: "Example Works", topic: "enterprise_value", news: "Independent testers measured time saved in ten factories.", do: "Look for the effect on cost.", for: "engineer", source: "example-research", levels: [1, 4, 4, 4, 4], figure: ["30", "percent"] },
    { name: "Small open model", title: "A small open model runs on a laptop", on: "2026-10-06", org: "Example Labs", topic: "models_agents", news: "The model runs without a network connection.", do: "Run it on one private task.", for: "engineer", source: "example-start-ups", startUp: true, marker: "incremental", region: "nz" },
  ];
  const ids: Record<string, string> = {};
  const idOf = (name: string) => ids[name] ?? assert.fail(`No sample item is called ${name}`);
  for (const i of early) ids[i.name] = await addItem(october, i);
  const firmA = await finding("example-firm-a", octoberReading, "2026-10-20", { firm: "Northwind Advisory", topic: "enterprise_value", figure: "39", unit: "percent", finding: "Few firms in this made-up survey saw profit rise", meaning: "Use is ahead of results", sample: "1,000 example leaders" });
  const research = await finding("example-research", october, "2026-10-12", { firm: "Example Research", topic: "software_it", figure: "14", unit: "percent", finding: "Made-up study of support teams", meaning: "New staff gain most", sample: "5,000 example staff" });
  await writeUp("2026-10-01", october, Object.values(ids), [research, firmA]);
  await addVersions(db);
  const themes = new Map<string, string>();
  const claims = new Map<string, string>();
  for (const theme of THEMES) {
    const made = await addTheme(db, "2026-10-01", theme);
    themes.set(theme.short, made.theme);
    claims.set(theme.short, made.claim);
  }
  /** Lets the newest evidence about one development bear on a theme. */
  const signal = async (month: string, runId: string, item: string, theme: string, direction: string) => {
    const { rows } = await db.query("select id, revision, direction, proof from tracker.evidence where item_id = $1 order by made_at desc, id desc limit 1", [idOf(item)]);
    await add(db, "signal", { claim_id: claims.get(theme), evidence_id: rows[0]!.id, evidence_revision: rows[0]!.revision, origin_id: await add(db, "origin_group", { what: `Example study of ${item}` }), issue_id: month, run_id: runId, direction, bearing: "direct", vendor: rows[0]!.proof === 1 });
  };
  await addRatingVersions(db);
  const rated = async (name: string, runId: string, theme: string, r: Omit<NewRating, "item" | "run" | "themes" | "evidence">) => {
    const { rows } = await db.query("select id from tracker.evidence where item_id = $1 order by made_at desc, id desc limit 1", [idOf(name)]);
    return addRating(db, { ...r, item: idOf(name), run: runId, themes: [themes.get(theme)!], evidence: rows.map((e) => e.id) });
  };
  await rated("Helpdesk assistants", october, "Example service", { kind: "opportunity", type: "Enterprise use", levels: [3, 2, 1, 4], blind: [3, 2, 0.5, 4], need: "customers" });
  await rated("Coding helpers", october, "Example agents", { kind: "opportunity", type: "Market data", levels: [3, 0.5, 0.5, 2], need: "software" });
  await rated("Claims automation", october, "Example returns", { kind: "opportunity", type: "Enterprise use", levels: [1, 2, 1, 3], need: "return" });
  await rated("Service agent reversal", october, "Example service", { kind: "risk", type: "Enterprise use", levels: [3, 2, 1, 2], need: "customers" });
  await rated("Agent platform", october, "Example agents", { kind: "opportunity", type: "New capability", levels: [3, 1, 1, 1], need: "tasks" });
  await updateOutlooks(db, "2026-10-01");
  await db.query("select tracker.freeze_issue('2026-10-01', $1)", [JSON.stringify([{ publisher: "Fabrikam Partners", why: "not read this month" }])]);

  // November: one label rises, one falls, one item is archived, one Gold candidate is held.
  const november = await run("automatic", "2026-11-01");
  const novemberReading = await run("reading", "2026-11-01");
  const rescore = async (name: string, given: number[], more: Record<string, unknown>) => {
    const e = await evidence(idOf(name), "example-research", november, "2026-11-12", { finding: `New made-up evidence about ${name}`, kind: "study", ...more });
    await db.query("update tracker.item set current_score_id = $2, last_evidence = '2026-11-12' where id = $1", [idOf(name), await addScore(db, { item: idOf(name), run: november, levels: given, evidence: [e] })]);
  };
  await rescore("Agent platform", [2, 3, 3, 2, 1], { figure: "11", unit: "percent" }); // Watch to Promising
  await rescore("Service agent reversal", [0, 2, 2, 0, 1], { direction: "contradicts" }); // Promising to Watch
  await db.query("update tracker.item set status = 'archived' where id = $1", [idOf("Finance chat tool")]);
  const later: Item[] = [
    { name: "Contract review", title: "Contract review tool cuts legal costs", on: "2026-11-10", org: "Example Legal", topic: "enterprise_value", news: "Three companies reported lower legal costs.", do: "Check what the reviewers still do by hand.", for: "consultant", source: "example-firm-a", levels: [3, 3, 3, 3, 3], blind: [2, 2, 3, 2, 2], figure: ["25", "percent"], kind: "company_result" },
    { name: "Seed round for test tool", title: "A testing start-up raises its first round", on: "2026-11-17", org: "Example Start", topic: "software_it", news: "The start-up will build tools that check AI output.", do: "Watch for a first customer.", for: "engineer", source: "example-start-ups", startUp: true, levels: [0, 2, 1, 1, 0], kind: "funding", figure: ["4", "million dollars"], region: "au" },
    { name: "Record-keeping rule", title: "A made-up rule on AI records takes effect", on: "2026-11-24", org: "Example Government", topic: "trust_regulation", news: "Companies must keep records of automated decisions.", do: "List the decisions your tools make.", for: "consultant", source: "example-filings" },
  ];
  for (const i of later) ids[i.name] = await addItem(november, i);
  const platform = await finding("example-platform", november, "2026-11-20", { firm: "Example Gateway", topic: "models_agents", figure: "62", unit: "percent", finding: "Open models grew on this made-up gateway", meaning: "Adoption, not business results", about_itself: true, data_covered: "Requests from its own customers over a year", publisher_interest: "It sells the gateway it measured" });
  const firmB = await finding("example-firm-b", novemberReading, "2026-11-18", { firm: "Fabrikam Partners", topic: "skills_careers", figure: "70", unit: "percent", finding: "Most leaders in this made-up survey plan training", meaning: "Skills are the next limit", sample: "600 example leaders" });
  await writeUp("2026-11-01", november, [idOf("Helpdesk assistants"), idOf("Agent platform"), idOf("Record-keeping rule"), idOf("Contract review")], [platform, firmB]);
  await signal("2026-11-01", november, "Agent platform", "Example agents", "supports");
  await signal("2026-11-01", november, "Service agent reversal", "Example service", "contradicts");
  await rated("Agent platform", november, "Example agents", { kind: "opportunity", type: "New capability", levels: [10, 1, 1, 2], need: "tasks" });
  await rated("Contract review", november, "Example returns", { kind: "opportunity", type: "Competitor move", levels: [10, 1, 0.5, 2], need: "return" });
  await rated("Record-keeping rule", november, "Example rules", { kind: "rule", type: "Law and rules", levels: [10, 3, 2, 4], blind: [10, 3, 0.5, 4], need: "govern" });
  await updateOutlooks(db, "2026-11-01");
  await db.query("select tracker.freeze_issue('2026-11-01')");
  await add(db, "correction", { issue_id: "2026-11-01", record_type: "item", record_id: idOf("Record-keeping rule"), original: "Companies must keep records of automated decisions.", replacement: "Large companies must keep records of automated decisions.", reason: "The rule covers large companies only", made_on: "2026-12-05" });

  // December: the current month, still open.
  const december = await run("automatic", "2026-12-01");
  const alert = await run("alert", "2026-12-01");
  ids["Voice agent"] = await addItem(december, { name: "Voice agent", title: "A voice agent answers in five languages", on: "2026-12-03", org: "Example Labs", topic: "customer_crm", news: "The agent answers calls in five languages.", do: "Test it with one call script.", for: "engineer", source: "example-vendor", marker: "material" });
  ids["Reasoning model"] = await addItem(alert, { name: "Reasoning model", title: "A new model plans longer tasks", on: "2026-12-09", org: "Example Labs", topic: "models_agents", news: "The model finished longer tasks in the maker’s own tests.", do: "Try it on a task that failed before.", for: "engineer", source: "example-vendor", marker: "breakthrough", status: "provisional" });
  await add(db, "alert", { item_id: idOf("Reasoning model"), run_id: alert, event: "new_capability", what_is_unknown: "No one outside the maker has tested it." });
  await add(db, "item", { run_id: december, title: "A link waiting to be checked", owner_note: "Example note from the owner" });
  await writeUp("2026-12-01", december, [idOf("Helpdesk assistants"), idOf("Claims automation"), idOf("Voice agent")], [platform, firmA], false);
  await addSkills(db, "2026-12-01", december, "2026-12-20", themes, idOf, SKILLS);
  await addThemePages(db, "2026-10-01", "2026-10-31", themes, Object.fromEntries(THEMES.map((t) => [t.short, samplePage(t.short)])));
  const from = { source_name: "Example Research", source_date: "1 October 2026", source_url: "https://research.example.com/theme" };
  await addCases(db, "2026-10-31", { themes: THEMES.map((t) => ({
    id: themes.get(t.short)!, short_name: t.short, why: "More made-up teams use the tool every year.", impact: "Teams would plan their work in another way.", today: "28.5% of made-up teams (September 2026)", today_source: from,
    prediction: "By the end of 2027, at least 40% of made-up teams will use the tool.", decided_by: "The example survey.",
    evidence: [{ ...from, side: "towards", text: "28.5% of made-up teams used the tool, up from 12% a year earlier." }, { ...from, side: "against", text: "Half of them tried it only once." }, { ...from, side: "background", text: "The example survey asks 500 made-up teams.", more_sources: [{ name: "Example Filings Office", url: "https://filings.example.com/theme" }] }],
  })) });
  await addIdeas(db, "2026-12-01", december, "2026-12-20", sampleIdeas(idOf));
  await addOptions(db, "2026-12-01", await sampleOptions(db));
  const fresh = await evidence(idOf("Claims automation"), "example-research", december, "2026-12-14", { finding: "Made-up accounts show the saving lasted a second year", kind: "study", proof: 4 });
  assert.ok(fresh);
  await signal("2026-12-01", december, "Claims automation", "Example returns", "supports");
  await rated("Claims automation", december, "Example returns", { kind: "opportunity", type: "Enterprise use", levels: [3, 2, 1, 3], need: "return" });
  await rated("Voice agent", december, "Example service", { kind: "opportunity", type: "New capability", levels: [3, 1, 1, 1], need: "customers" });
  await updateOutlooks(db, "2026-12-01");
  await addPageTexts(db, "2026-12-01", december, themes, [
    { theme: "Example agents", month: "2026-10-01", name: "Example platform", state: "happened", what: "A made-up vendor widened its agent platform." },
    { theme: "Example service", month: "2026-11-01", name: "Example reversal", state: "happened", what: "A made-up retailer brought people back to its service team." },
    { theme: "Example returns", month: "2026-12-01", name: "Example accounts", state: "happened", what: "Made-up accounts showed a saving that lasted." },
    { theme: "Example agents", month: "2026-12-01", name: "Example model", state: "happened", what: "A made-up maker released a new model.", rank: 2 },
    { theme: "Example rules", month: "2027-06-01", name: "Example rule", state: "coming", question: "Will the made-up rule arrive on time?", what: "A made-up rule is due to start. We predict no delay." },
  ], ["consultant", "engineer", "student"].map((reader) => ({ theme: "Example returns", reader, sentence: `Example takeaway for a${reader === "engineer" ? "n" : ""} ${reader}.`, action: "Time one task before and after.", figure: "14%", meaning: "of made-up teams measured a gain.", source: "Example Research, December 2026" })));
  await add(db, "document", { source_id: "example-research", run_id: december, title: "Found but not read", url: "https://research.example.com/unread", published: "2026-12-11", fingerprint: "sample-unread" });

  const search = await run("search", "2026-12-09");
  await add(db, "lead", { run_id: search, title: "State of Example Payments", publisher: "Example Payments", url: "https://payments.example.com/report", published: "2026-12-02", topic: "enterprise_value", reason: "Measured on its own payment records", test_answers: { on_search: { own_evidence: true, stated_method: true, right_to_know: true, recent_and_open: true } }, test_passed: true, terms_result: "unclear" });
}

/** Made-up skills: a path for four of the five human skills, and one link whose theme has no technical skill. */
const PAGE = "https://research.example.com/skills";
const detail = (name: string, figure?: string) => ({ name, figure, found: figure ? "of made-up employers call it important." : "A made-up trial found that it helps.", step: "Try it once this week.", basis: figure ? ("survey" as const) : ("not_scored" as const), source: ["Example survey", PAGE] as [string, string] });
const row = (says: string) => ({ says, sources: [["Example study", PAGE, "supports"], ["Example trial", `${PAGE}-trial`, "disagrees"]] as NewSkills["rows"]["ideas"]["sources"] });
const samplePage = (short: string): NewThemePage => {
  const link = "https://research.example.com/theme", source = ["Example Research", "1 October 2026", link] as [string, string, string];
  return {
    why: "In this made-up example, the change would alter how teams plan their work.", mind: "Two flat readings in a row would lower the chance.",
    use: short === "Example agents" ? { level: "In use", words: "Two made-up surveys agree.", sources: [["Example Research", link], ["Example Filings Office", "https://filings.example.com/theme"]] } : { words: "We need two independent sources, and have one so far." },
    for: [{ text: `A made-up fact in favour of ${short}.`, direct: true, source }], against: short === "Example rules" ? [] : [{ text: `A made-up fact against ${short}.`, source }],
    numbers: [{ title: "Example teams that use the tool", who: "500 made-up teams", question: "Do you use the tool?", unit: "%", source: "Example Research", weak: "Every number here is invented", line: 40, readings: [{ on: "2025-09-30", label: "2025", period: "September 2025", value: 12, sample: "500 made-up teams", url: link }, { on: "2026-09-30", label: "2026", period: "September 2026", value: 28.5, sample: "500 made-up teams", url: link, margin: 2 }] }],
    examples: short === "Example rules" ? [] : [{ kind: "company", name: "Example Insurance", what: "Cut the cost of simple claims.", proof: 3, source }, { kind: "free", name: "Example Toolkit", what: "A made-up free tool.", proof: 1, source }],
    check: { question: "Will the made-up measure reach 30%?", forecast: 0.6, due: "2027-03-31" },
  };
};

const SKILLS: NewSkills = {
  details: { critical_thinking: [detail("Checking answers", "61%"), detail("Knowing a subject")], judgment: [detail("Doing what is fair")], people: [detail("Clear words", "72%")], creativity: [detail("Fresh ideas", "40%")], adaptability: [detail("Learning new tools")] },
  rows: { governance: row("A made-up finding about rules."), security: row("A made-up finding about alerts."), inputs: row("A made-up finding about data."), outputs: row("A made-up finding about tests."), ideas: row("A made-up finding about ideas."), others: row("A made-up finding about replies.") },
  technical: [
    { name: "Plan the handover", topic: "customer_crm", themes: ["Example service"], on: ["Helpdesk assistants", "Service agent reversal"], figure: "14%", found: "more made-up issues solved an hour.", step: "Sketch one handover.", practice: "Test it on five old cases." },
    { name: "Measure results", topic: "enterprise_value", themes: ["Example returns", "Example service"], on: ["Claims automation"], figure: "8%", found: "lower cost in made-up accounts.", step: "Time one task.", practice: "Time it again a month later." },
    { name: "Keep good records", topic: "trust_regulation", themes: ["Example rules"], on: ["Seed round for test tool"], found: "A made-up rule asks for records.", step: "List one tool’s decisions.", practice: "Ask a friend to find one." },
  ],
  links: [
    { human: "critical_thinking", signal: "Claims automation", theme: "Example returns", skill: "Measure results", reason: "Someone has to check the made-up accounts." },
    { human: "judgment", signal: "Record-keeping rule", theme: "Example rules", skill: "Keep good records", reason: "The made-up rule asks who decides." },
    { human: "people", signal: "Helpdesk assistants", theme: "Example service", skill: "Plan the handover", reason: "Made-up staff still answered." },
    { human: "people", signal: "Service agent reversal", theme: "Example service", skill: "Plan the handover", reason: "Made-up customers asked for a person." },
    { human: "critical_thinking", signal: "Helpdesk assistants", theme: "Example service", skill: "Measure results", reason: "The made-up gain needs checking." },
    { human: "adaptability", signal: "Agent platform", theme: "Example agents", reason: "Made-up work is changing." },
  ],
  certifications: [
    { name: "Example Strategist", provider: "Example Academy", url: "https://academy.example.com/strategist", status: "open", theme: "Example returns", forWhom: "For consultants.", whyNow: "A made-up saving lasted.", checked: "2026-12-20" },
    { name: "Example Builder", provider: "Example Academy", url: "https://academy.example.com/builder", status: "retiring", theme: "Example agents", forWhom: "For engineers.", whyNow: "A made-up platform grew.", checked: "2026-10-01" },
    { name: "Example Closed Exam", provider: "Example Academy", url: "https://academy.example.com/closed", status: "closed", theme: "Example agents", forWhom: "For engineers.", whyNow: "It has closed.", checked: "2026-12-20" },
    { name: "Example Members’ Exam", provider: "Example Academy", url: "https://academy.example.com/members", status: "restricted", theme: "Example service", know: "Only for made-up members.", checked: "2026-12-20" },
  ],
};

/** Three signals looked at four ways: ideas kept, dropped for each reason, and merged. */
function sampleIdeas(idOf: (name: string) => string): NewIdeas {
  const link = "https://research.example.com/news";
  const idea = (angle: Angle, name: string, more: object) => ({ angle, saw: `A made-up finding about ${name.toLowerCase()}.`, name, says: `A made-up idea called ${name.toLowerCase()}.`, ...more });
  const kept = (does: Does, form: string, alone: boolean, points: number, count = 1) => ({ does, form, alone, aloneWhy: alone ? "One person can draft it." : "It needs a team’s records.", freeCheckedOn: "2026-12-20", ...(points ? { example: { note: "A made-up company did this and measured the result.", exact: false, points, count } } : {}) });
  const way = (kind: WayForward["kind"], field: WayForward["field"]): WayForward => ({
    kind, field, problem: "Made-up problem.", who_pays: "A made-up buyer.", why_now: "Costs fell.", first_test: "Ask three possible buyers.", proves_it_wrong: "None would pay.", ai_does: ["Drafts a first version"], people_do: ["Check the draft"],
    resources: [{ name: "Example tool", what: "Free, made-up software.", link }, { name: "One team’s records", what: "With permission to use them.", link: null }],
    similar_example: { who: "Example Insurance", found: "It saved a made-up 8%.", limits: "It was a different kind of company.", link }, warning_case: { who: "Example Retail", found: "It brought people back after complaints.", instead: "Keep a person there for hard cases.", link },
    role_uses: { consultant: "Offer a made-up trial.", engineer: "Build a made-up helper.", student: "Explain it in one page." },
  });
  return {
    sample: true,
    signals: [
      { item: idOf("Helpdesk assistants"), question: "What if the tool helps new staff most?", ideas: [
        idea("affected", "Newcomers first", { ...kept("automate", "prototype", false, 65), link }), idea("best_worst", "Handover map", kept("automate", "prototype", false, 0)),
        idea("closer", "Local buying guide", { dropped: { reason: "guesswork", note: "We found no local results, so it would be guesswork." } }), idea("lasts", "Value check", kept("challenge", "report", false, 30)),
      ] },
      { item: idOf("Claims automation"), question: "Who loses if only large firms can afford it?", ideas: [
        idea("affected", "Small-firm workshop", { ...kept("explain", "workshop", true, 48), next: { on: "2027-06-01", link } }), idea("best_worst", "Claims adviser", { dropped: { reason: "evidence_against", note: "The evidence points against it." } }),
        idea("closer", "Industry page", { ...kept("explain", "small website", true, 0), next: { on: "2027-06-01", link } }), idea("lasts", "Starter list", { merged: { into: "Small-firm workshop", note: "Joined with the Small-firm workshop." } }),
      ] },
      { item: idOf("Record-keeping rule"), question: "Who loses if a company finds out too late?", ideas: [
        idea("affected", "Readiness review", { ...kept("track", "workshop", false, 80), next: { on: "2027-02-01", link } }), idea("best_worst", "Rules checker", { dropped: { reason: "free_version", note: "A made-up office already offers one, free.", free: link }, freeCheckedOn: "2026-12-20" }),
        idea("closer", "Local rules guide", { dropped: { reason: "guesswork", note: "It would be guesswork." } }), idea("lasts", "Decision register", { ...kept("track", "template", true, 56), next: { on: "2027-02-01", link } }),
      ] },
    ],
    best: { "Newcomers first": way("proposal", "our_domain"), "Decision register": way("start_up", "open_field"), "Small-firm workshop": way("product", "open_field") },
  };
}

/** Every made-up idea as something to choose, with one more for each signal. Two briefs are ready, and the rest are not. */
export async function sampleOptions(db: Db): Promise<OptionFile> {
  const { rows } = await db.query<{ signal: string; name: string; says: string; does: Does | null; form: string | null; effort: Effort | null; timing: Timing | null; points: number | null; outcome: string; note: string | null }>(
    "select i.short_name as signal, p.name, p.says, p.does, p.form, p.effort, p.timing, nullif(p.example_points, 0) as points, p.outcome, p.outcome_note as note from pilot.idea_paths p join pilot.items i on i.id = p.item_id where p.issue_id = '2026-12-01' order by p.id");
  const link = "https://research.example.com/news";
  const brief = (name: string): Brief => ({
    pitch: `A made-up reason to try ${name.toLowerCase()}.`, figures: [{ figure: "12%", meaning: "less made-up waiting" }], results: [{ who: "Example Insurance", what: "It saved a made-up 8%.", told_by: "Told by the seller", link }],
    not_proven: "It was one made-up company.", not_proven_link: link, how: ["Start with one team.", "Compare it with another."], areas: [{ name: "The first week", what: "What new staff ask." }], tools: [{ name: "Example tool", what: "Free, made-up software.", link }],
    search_words: ["example words"], start_here: "Write down ten made-up questions.", discuss: ["Who would use this example?"],
  });
  const extra = [...new Set(rows.map((r) => r.signal))].map((signal, n) => ({ name: `Customer map ${n + 1}`, signal, says: "A made-up idea for customers.", good_to_know: null, tag: "Customer transformation" as const, effort: "under_a_week" as const, timing: "no_rush" as const, effort_and_timing_are: "estimate", shape: null, value_score: null, brief: null }));
  return { ideas: [...rows.map((r) => ({
    name: r.name, signal: r.signal, says: r.says, good_to_know: r.outcome === "kept" ? null : r.note, tag: r.outcome === "kept" ? ("We recommend" as const) : null, effort: r.effort ?? ("under_a_week" as const), timing: r.timing ?? ("no_rush" as const), effort_and_timing_are: r.effort ? "stored" : "estimate",
    shape: r.does ? `${DOES[r.does].name}, as a ${r.form}` : null, value_score: r.points, brief: ["Newcomers first", "Small-firm workshop"].includes(r.name) ? brief(r.name) : null,
  })), ...extra] };
}

/** More made-up records, so every part of the owner's desk has something in it. The month used is the sample's open one, December 2026. */
export async function addDeskSample(db: Db): Promise<void> {
  const month = "2026-12-01";
  await db.exec("begin; set local search_path = tracker");
  try {
    const run = await add(db, "run", { kind: "search", covers_month: month, started_on: "2026-12-14", cap_cents: 200, state: "finished", step: "search" });
    const read = await add(db, "run", { kind: "one_click", covers_month: month, started_on: "2026-12-15", cap_cents: 400, state: "finished", step: "publish live" });
    const find = (n: number, more: Record<string, unknown>) => add(db, "lead", { run_id: run, title: `Example report ${n}`, publisher: `Example Publisher ${n}`, url: `https://find${n}.example.com/report`, published: "2026-12-10", reason: "An example reason for looking at it.", ...more });
    await find(1, { terms_result: "unclear", terms_url: "https://find1.example.com/terms" });
    await find(2, { terms_result: "barred", terms_url: "https://find2.example.com/terms" });
    const rule = { terms_result: "allowed", terms_url: "https://find3.example.com/terms", terms_clause: "You may read, copy and reuse this for any purpose.", test_passed: true };
    const source = await add(db, "source", { id: "example-publisher-3", name: "Example Publisher 3", publisher: "Example Publisher 3", publisher_view: "press", url: "https://find3.example.com", lane: "ask_first", route: "single_page", clearance: "cleared", cleared_by: "Example Owner", cleared_on: "2026-12-14", basis: rule.terms_clause, terms_url: rule.terms_url, terms_checked: "2026-12-14", found_by: "scout", new_until: "2027-01-31", allowed_hosts: "{find3.example.com}" });
    await find(3, { ...rule, decision: "added", decided_by: "rule", decided_on: "2026-12-14", source_id: source });
    for (const n of [1, 2, 3]) await add(db, "document", { source_id: "example-start-ups", run_id: read, title: `Example article ${n}`, url: `https://startups.example.com/late${n}`, published: "2026-12-12", fingerprint: `late-${n}` });
    await db.query("update source set may_ask = true, covers = 'Example reports', terms_say = 'Example terms.' where id = 'example-firm-a'");
    await add(db, "source", { id: "example-off", name: "Example data service", publisher: "Example data service", publisher_view: "researcher", url: "https://off.example.com", lane: "open", route: "api", switched_on: false, needs_first: "A free account, and a key from it.", covers: "Example data", terms_say: "Free for any use.", terms_url: "https://off.example.com/terms", terms_checked: "2026-12-14" });

    // A new theme with everything it needs except the owner's yes, and three changes to the themes there are.
    const fresh = await add(db, "theme", { area_id: "people", name: "Example new theme (made up)", short_name: "Example new", meaning: "A made-up change, for testing the page.", joined_because: "Example reason for following it.", reader_question: "What would you do about this example?" });
    await add(db, "theme_position", { theme_id: fresh, place: 2, from_month: month }, "theme_id");
    await add(db, "claim", { theme_id: fresh, wording: "By the end of 2027, the made-up measure reaches its line.", in_plain_words: "We expect the made-up measure to reach its line.", deciding_reading: "The last reading of 2027", threshold: "Example line", decided_by: "Example Research", ends_on: "2027-12-31", starts_on: month, starting_outlook: 0.45, starting_reasons: "Example reasons for starting at 45%." });
    for (const n of [1, 2]) {
      const measure = await add(db, "measure", { theme_id: fresh, who_is_measured: `Example group ${n}`, question: `Example question ${n}`, unit: "%", source_id: "example-research" });
      await add(db, "measure_reading", { measure_id: measure, read_on: "2026-11-30", value: 20 + n, sample: "Example sample", period: "November 2026", url: "https://research.example.com/measure" }, "measure_id");
    }
    const { rows } = await db.query<{ id: string }>("select id from theme where id <> $1 order by id", [fresh]);
    const ids = rows.map((r) => r.id);
    await add(db, "theme_proposal", { issue_id: month, kind: "joined", themes: `{${fresh}}`, title: "Start following Example new theme", reason: "Five made-up signals now point to it." });
    await add(db, "theme_proposal", { issue_id: month, kind: "merged", themes: `{${ids[2]},${ids[3]}}`, title: "Join two made-up business themes into one", reason: "The same made-up signals now move both." });
    await add(db, "theme_proposal", { issue_id: month, kind: "left", themes: `{${ids[5]}}`, title: "Stop following Example models", reason: "No made-up signal for three months." });
    await db.exec("commit");
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}
