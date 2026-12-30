// Made-up data for building and testing the screens. Every organisation, figure and finding here is invented.
// It goes in through the same rules as real data, and its labels come from the real scoring code.
// Never load it into the live database: real records are never deleted, so it could not be taken out again.
import assert from "node:assert/strict";
import { QUESTIONS, score, settle, VERSION_1, type Levels } from "../src/lib/scoring.ts";
import type { Db } from "./migrate.ts";

const NUMBERS = [..."12345"].map(Number);

export async function loadSample(db: Db): Promise<void> {
  const { rows } = await db.query("select count(*)::int as n from tracker.source");
  if (rows[0]!.n > 0) throw new Error("This database already has records. Sample data only goes into an empty one");
  await db.exec("begin; set local search_path = tracker");
  try {
    await fill(db);
    await db.exec("commit");
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

async function add(db: Db, table: string, row: Record<string, unknown>, returning = "id"): Promise<any> {
  const names = Object.keys(row);
  const { rows } = await db.query(
    `insert into tracker.${table} (${names.join(", ")}) values (${names.map((_, i) => `$${i + 1}`).join(", ")}) returning ${returning}`,
    Object.values(row).map((v) => (v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v)),
  );
  return rows[0]![returning];
}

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
      url: link(source, "evidence"), published, checked: published, direction: "supports", check_result: "passed", ...more,
    });
  };

  const scoreItem = async (item: string, runId: string, given: number[], blind: number[] | undefined, ids: string[]) => {
    const levels = Object.fromEntries(QUESTIONS.map((q, i) => [q, given[i]])) as Levels;
    const first = score(levels, VERSION_1);
    const row = (l: Levels, by: string) => ({
      item_id: item, run_id: runId, scoring_version: "v1", scored_by: by, agent_version: "sample", model: "none", ...l,
      ...Object.fromEntries(QUESTIONS.map((q) => [`${q}_reason`, `${ids[0]} supports level ${l[q]} (made up).`])),
    });
    const insert = async (values: Record<string, unknown>) => {
      const id = await add(db, "score", values);
      for (const question of QUESTIONS) for (const e of ids) await add(db, "score_evidence", { score_id: id, question, evidence_id: e, evidence_revision: 1 }, "score_id");
      return id;
    };
    let second, pair = null;
    if (blind) {
      const l = Object.fromEntries(QUESTIONS.map((q, i) => [q, blind[i]])) as Levels;
      second = score(l, VERSION_1);
      pair = await insert({ ...row(l, "blind_agent"), points: second.points, label: second.label });
    }
    const settled = settle(first, second, VERSION_1);
    return insert({ ...row(levels, "agent"), points: first.points, label: settled.label, held_reason: settled.heldReason, blind_pair_id: pair });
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
      scoreId = await scoreItem(id, runId, i.levels, i.blind, ids);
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
  const writeUp = async (month: string, runId: string, items: string[], findings: string[]) => {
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
    for (const [n, kind] of ["start_up", "product", "proposal"].entries()) {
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
  await db.query("select tracker.freeze_issue('2026-10-01', $1)", [JSON.stringify([{ publisher: "Fabrikam Partners", why: "not read this month" }])]);

  // November: one label rises, one falls, one item is archived, one Gold candidate is held.
  const november = await run("automatic", "2026-11-01");
  const novemberReading = await run("reading", "2026-11-01");
  const rescore = async (name: string, given: number[], more: Record<string, unknown>) => {
    const e = await evidence(idOf(name), "example-research", november, "2026-11-12", { finding: `New made-up evidence about ${name}`, kind: "study", ...more });
    await db.query("update tracker.item set current_score_id = $2, last_evidence = '2026-11-12' where id = $1", [idOf(name), await scoreItem(idOf(name), november, given, undefined, [e])]);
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
  await db.query("select tracker.freeze_issue('2026-11-01')");
  await add(db, "correction", { issue_id: "2026-11-01", record_type: "item", record_id: idOf("Record-keeping rule"), original: "Companies must keep records of automated decisions.", replacement: "Large companies must keep records of automated decisions.", reason: "The rule covers large companies only", made_on: "2026-12-05" });

  // December: the current month, still open.
  const december = await run("automatic", "2026-12-01");
  const alert = await run("alert", "2026-12-01");
  ids["Voice agent"] = await addItem(december, { name: "Voice agent", title: "A voice agent answers in five languages", on: "2026-12-03", org: "Example Labs", topic: "customer_crm", news: "The agent answers calls in five languages.", do: "Test it with one call script.", for: "engineer", source: "example-vendor", marker: "material" });
  ids["Reasoning model"] = await addItem(alert, { name: "Reasoning model", title: "A new model plans longer tasks", on: "2026-12-09", org: "Example Labs", topic: "models_agents", news: "The model finished longer tasks in the maker’s own tests.", do: "Try it on a task that failed before.", for: "engineer", source: "example-vendor", marker: "breakthrough", status: "provisional" });
  await add(db, "alert", { item_id: idOf("Reasoning model"), run_id: alert, event: "new_capability", what_is_unknown: "No one outside the maker has tested it." });
  await add(db, "item", { run_id: december, title: "A link waiting to be checked", owner_note: "Example note from the owner" });
  await writeUp("2026-12-01", december, [idOf("Helpdesk assistants"), idOf("Claims automation"), idOf("Voice agent")], [platform, firmA]);
  await add(db, "document", { source_id: "example-research", run_id: december, title: "Found but not read", url: "https://research.example.com/unread", published: "2026-12-11", fingerprint: "sample-unread" });

  const search = await run("search", "2026-12-09");
  await add(db, "lead", { run_id: search, title: "State of Example Payments", publisher: "Example Payments", url: "https://payments.example.com/report", published: "2026-12-02", topic: "enterprise_value", reason: "Measured on its own payment records", test_answers: { on_search: { own_evidence: true, stated_method: true, right_to_know: true, recent_and_open: true } }, test_passed: true, terms_result: "unclear" });
}
