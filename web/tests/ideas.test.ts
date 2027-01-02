/** The order of our best guesses, and the visitor's own idea. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { connect } from "../db/connect.ts";
import type { NewIdeas, WayForward } from "../db/ideas.ts";
import { migrate } from "../db/migrate.ts";
import { loadSample, sampleOptions } from "../db/sample.ts";
import { corrected, moreIdeas, newOptions } from "../pipeline/month.ts";
import { standingOf, entries, timeBox, rate, move, keptOwn, keepOwn, byValue, affectedLine, briefText, byProof, CHOICES, filled, rankIdeas, summary, timingOf, withPlace, worstLine, type IdeaOption, type Own } from "../src/lib/ideas.ts";

const idea = (name: string, points: number | null, count = 1, more = {}) => ({ name, outcome: "kept" as const, effort: "under_a_week" as const, timing: "this_year" as const, example_points: points, example_count: count, ...more });

test("Proof sets the order, examples settle a tie, and effort and timing only rule ideas out", () => {
  const ranked = rankIdeas([
    idea("fourth", 40), idea("tie, one example", 56), idea("tie, three examples", 56, 3), idea("strongest", 65, 1, { effort: "several_weeks" }),
    idea("too slow", 90, 1, { effort: "several_weeks", timing: "soon" }), idea("only the problem", 0), idea("no example", null), idea("left out", 99, 1, { outcome: "dropped" }),
  ]);
  assert.deepEqual(ranked.map((i) => i.name), ["strongest", "tie, three examples", "tie, one example"]);
  assert.deepEqual(rankIdeas([idea("only the problem", 0)]), []);
});

test("The next known date sets the timing", () => {
  assert.deepEqual([null, "2027-03-31", "2027-04-01", "2027-12-31", "2028-01-01"].map((d) => timingOf(d, "2026-12-01")), ["no_rush", "soon", "this_year", "this_year", "no_rush"]);
});

test("Choices use the visitor's own place, and the summary leaves out what was not answered", () => {
  assert.equal(filled("A plain guide for [industry] in [place]", {}), "A plain guide for your industry in your place");
  assert.equal(filled("A plain guide for [industry] in [place]", { industry: "Health", place: "Fiji" }), "A plain guide for health in Fiji");
  assert.equal(affectedLine("New staff", "Do it faster"), "Help new staff do it faster");
  assert.equal(worstLine("A rule is broken", "A second check by a person"), "A second check by a person, in case a rule is broken");
  assert.equal(summary({}, []), "");
  assert.equal(summary({ kind: "Who loses if", ask: "the rules change halfway?", affected: "Help students" }, []), "Question: Who loses if the rules change halfway?\n\nWho is affected: Help students");
});

test("A new place goes into a line that came from a choice, never into one the visitor typed", () => {
  const choice = CHOICES.closer.find((c) => c.includes("[place]"))!;
  const own = { place: "New Zealand", closer: filled(choice, { place: "New Zealand" }) };
  assert.equal(withPlace(own, { place: "Australia" }).closer, filled(choice, { place: "Australia" }));
  assert.equal(withPlace({ ...own, closer: "Only for New Zealand farms" }, { place: "Australia" }).closer, "Only for New Zealand farms");
});

test("The visitor's own ideas and ours start unrated, and are listed by the value the visitor gives", () => {
  const ours = { id: 7, name: "Ours", says: "What ours does.", effort: "several_weeks", timing: "soon", points: 65 } as IdeaOption;
  let own: Own = { lasts: "How to choose one", extra: [{ id: 1, name: "Typed" }] };
  assert.deepEqual(entries(own, [ours]).map((e) => e.name), ["How to choose one", "Typed", "Ours"]);
  assert.deepEqual(keptOwn(own, [ours]), []);
  for (const e of entries(own, [ours])) own = keepOwn(own, e.key, true);
  assert.doesNotMatch(summary(own, [ours]), /65|Several weeks|Value/, "our view is never an answer");
  own = rate(rate(own, "extra-1", { value: "Low" }), "option-7", { value: "High", effort: CHOICES.effort[1], timing: CHOICES.timing[0], why_time: "A law starts" });
  const order = () => byValue(own, keptOwn(own, [ours])).map((e) => e.name);
  assert.deepEqual(order(), ["Ours", "Typed", "How to choose one"]);
  assert.match(summary(own, [ours]), /^IDEA 1: Ours\nWhat ours does\.\nWork: Several weeks\nTiming: Within 3 months\nTight: The news may move on before it is ready\.\nWhy this time: A law starts\nValue: High\n\nIDEA 2: Typed\nValue: Low\n\nIDEA 3: How to choose one$/);
  own = { ...own, first: "extra-1" };
  assert.deepEqual(order(), ["Typed", "Ours", "How to choose one"]);
  own = keepOwn(own, "extra-1", false);
  assert.equal(own.first, undefined);
  assert.deepEqual(order(), ["Ours", "How to choose one"]);
  assert.equal(keptOwn(own, []).length, 1, "an idea let go in the walkthrough leaves the list");
});

test("The time box needs both answers, and every pair of answers has one", () => {
  assert.equal(timeBox({ effort: CHOICES.effort[0] }), null);
  assert.deepEqual(CHOICES.timing.flatMap((timing) => CHOICES.effort.map((effort) => timeBox({ effort, timing })!.name)), ["Quick win", "Tight", "Head start", "Worth planning", "Strong time power", "Room to do it well"]);
});

test("Next goes through the kept ideas one by one, then opens the next part", () => {
  let own: Own = { affected: "A", lasts: "B" };
  assert.deepEqual(move(own, 0, 1, []), { part: 1 });
  assert.equal(move(own, 0, -1, []), null);
  assert.deepEqual(move(own, 4, 1, []), { part: 5 }, "nothing kept");
  own = keepOwn(keepOwn(own, "affected", true), "lasts", true);
  assert.deepEqual(move(own, 4, 1, []), { part: 4, now: "lasts" });
  assert.deepEqual(move({ ...own, now: "lasts" }, 4, 1, []), { part: 5 });
  assert.deepEqual(move({ ...own, now: "lasts" }, 4, -1, []), { part: 4, now: "affected" });
  assert.equal(move({ ...own, now: "lasts" }, 6, 1, []), null);
});

test("New signals join a month's ideas: one steps aside, a stored idea gains proof, and everything is ranked again", async () => {
  const { db, close } = await connect(undefined);
  try {
    await migrate(db);
    await loadSample(db);
    const way: WayForward = {
      kind: "product", field: "our_domain", problem: "A problem.", who_pays: "A buyer.", why_now: "Costs fell.", first_test: "Ask three buyers.", proves_it_wrong: "None would pay.", ai_does: ["Drafts"], people_do: ["Check"],
      resources: [{ name: "A tool", what: "Free software.", link: "https://example.com" }], similar_example: { who: "A firm", found: "It worked.", limits: "It was small.", link: "https://example.com" },
      warning_case: { who: "Another firm", found: "It stopped.", instead: "Keep a person there.", link: "https://example.com" }, role_uses: { consultant: "Offer a trial.", engineer: "Build it.", student: "Explain it." },
    };
    const more = (item: string): NewIdeas => ({
      sample: false, best: { "Handover map": way },
      signals: [{ item, question: "What if it never learns?", ideas: [
        { angle: "affected", saw: "A finding.", name: "New loop", says: "An idea.", does: "automate", form: "prototype", alone: false, aloneWhy: "It needs a team.", example: { note: "A pilot.", exact: true, points: 34, count: 1 } },
        { angle: "best_worst", saw: "A finding.", name: "New handover", says: "An idea.", merged: { into: "Handover map", note: "Already there." } },
        ...(["closer", "lasts"] as const).map((angle) => ({ angle, saw: "A finding.", name: `New ${angle}`, says: "An idea.", dropped: { reason: "guesswork" as const, note: "It would be guesswork." } })),
      ] }],
      aside: [{ item: "", why: "Its idea has been passed." }],
      found: { "Handover map": { note: "A real test.", exact: true, points: 60, count: 1, freeCheckedOn: "2027-01-02" } },
      standing: { "Newcomers first": "Stays first.", "Handover map": "New here." },
    });
    const { rows: [spare] } = await db.query<{ id: string }>("select id from tracker.item where id not in (select item_id from tracker.idea_signal) and merged_into is null order by id limit 1");
    const signalOf = async (name: string) => (await db.query<{ item_id: string }>("select item_id from tracker.idea_path where name = $1", [name])).rows[0]!.item_id;
    const given = more(spare!.id), month = "2026-12-01";
    await assert.rejects(moreIdeas(db, month, { ...given, aside: [{ item: await signalOf("Newcomers first"), why: "No longer needed." }] }, "2027-01-02"), /stays on the page/);
    await assert.rejects(moreIdeas(db, month, { ...given, best: {}, aside: [] }, "2027-01-02"), /needs its way forward/);
    const before = (await db.query("select from tracker.idea_path")).rows.length;
    await moreIdeas(db, month, { ...given, aside: [{ item: await signalOf("Small-firm workshop"), why: "Its idea has been passed." }] }, "2027-01-02");
    assert.equal((await db.query("select from tracker.idea_path")).rows.length, before + 4, "nothing is deleted");
    const top = (await db.query<{ name: string; standing: string | null }>("select name, standing from pilot.idea_paths where rank is not null order by rank")).rows;
    assert.deepEqual(top.map((t) => [t.name, t.standing]), [["Newcomers first", "Stays first."], ["Handover map", "New here."], ["Decision register", null]]);
    assert.deepEqual((await db.query<{ title: string }>("select title from pilot.best_ideas order by rank")).rows.map((r) => r.title), ["Newcomers first", "Handover map", "Decision register"]);
    assert.deepEqual((await db.query<{ place: number | null }>("select place from pilot.idea_signals order by place")).rows.map((r) => r.place), [1, 2, 3, null]);
  } finally { await close(); }
});

test("A correction withdraws the wrong evidence, replaces its texts and warning, and keeps the old records", async () => {
  const { db, close } = await connect();
  try {
    await migrate(db);
    await loadSample(db);
    const rows = async (sql: string, values: unknown[] = []) => (await db.query<any>(sql, values)).rows;
    const [old] = await rows("select e.id, e.item_id, e.source_id, e.published::text from pilot.evidence e where e.figure is not null and not exists (select from tracker.signal s where s.evidence_id = e.id) order by e.id limit 1");
    const [way] = await rows("select d.id, d.title, d.issue_id::text as month from pilot.best_ideas b join tracker.idea d on d.id = b.id order by b.rank limit 1");
    const [example] = await rows("select * from pilot.theme_examples order by id limit 1");
    const now = { source_id: old.source_id, url: (await rows("select url from tracker.source where id = $1", [old.source_id]))[0].url, title: "Example results", published: old.published, figure: "53", unit: "million dollars", finding: "reported cost", passage: "Example" };
    const warning = { who: "Example", found: "Its cost rose.", instead: "Measure first.", link: "https://example.com/results", news: "https://example.com/news" };
    const study = { who: "A study", found: "They gained 30%.", limits: "One company.", link: "https://example.com/study" };
    const path = (await rows("select * from tracker.idea_path where issue_id = $1 and name = $2", [way.month, way.title]))[0];
    const given = {
      evidence: [{ id: old.id, why: "It used the adjusted cost.", now, still: { ...now, figure: null, unit: null, finding: "people came back" } }], texts: [{ item: old.item_id, kind: "headline", body: `{{${old.id}}} spent` }], warnings: [{ idea: way.title, now: warning }], studies: [{ idea: way.title, saw: "A study of 5,172 people.", link: study.link, note: "They gained 30%.", example: study }],
      examples: [{ theme: example.theme_id, name: example.name, why: "It was too high.", what: "The right words.", source: ["Example", "1 January 2027", "https://example.com/a"] as [string, string, string] }],
    };
    const ratings = await rows("select * from tracker.item_rating order by id"), outlooks = await rows("select * from tracker.outlook order by claim_id, issue_id");
    await corrected(db, way.month, given, "2027-01-02");
    assert.equal((await rows("select from pilot.evidence where id = $1", [old.id])).length, 0);
    assert.deepEqual((await rows("select check_result from tracker.evidence where id = $1 order by revision", [old.id])).map((r) => r.check_result), ["passed", "failed"]);
    const [text] = await rows("select texts ->> 'headline' as words from pilot.items where id = $1", [old.item_id]);
    const [made] = await rows("select id, item_id from pilot.evidence where figure = '53' and finding = 'reported cost'");
    assert.deepEqual([made.item_id, text.words], [old.item_id, `{{evidence:${made.id}.figure}} spent`]);
    assert.equal((await rows("select from pilot.evidence where item_id = $1 and finding = 'people came back'", [old.item_id])).length, 1);
    const [best] = await rows("select warning_case from pilot.best_ideas where title = $1", [way.title]);
    assert.deepEqual(best.warning_case, warning);
    assert.deepEqual((await rows("select similar_example as s from pilot.best_ideas where title = $1", [way.title]))[0].s, study);
    assert.deepEqual((await rows("select * from tracker.idea_path where id = $1", [path.id]))[0], { ...path, saw: "A study of 5,172 people.", saw_link: study.link, example_note: "They gained 30%." }, "its rank and points stay");
    assert.equal((await rows("select from tracker.idea where id = $1 and replaced_at is not null", [way.id])).length, 1);
    assert.deepEqual((await rows("select what from pilot.theme_examples where theme_id = $1 and name = $2", [example.theme_id, example.name])).map((r) => r.what), ["The right words."]);
    assert.deepEqual([await rows("select * from tracker.item_rating order by id"), await rows("select * from tracker.outlook order by claim_id, issue_id")], [ratings, outlooks], "no rating or chance changes");
    const [counted] = await rows("select evidence_id as id from tracker.signal limit 1");
    await assert.rejects(corrected(db, way.month, { evidence: [{ id: counted.id, why: "No.", now }] }, "2027-01-02"), /counted signal/);
  } finally { await close(); }
});

test("The ideas to choose from match the stored ones, and a fuller file only adds briefs", async () => {
  const { db, close } = await connect(undefined);
  try {
    await migrate(db);
    await loadSample(db);
    const month = "2026-12-01", file = await sampleOptions(db);
    const on = async () => (await db.query<{ name: string; brief: object | null; points: number | null; tag: string | null }>("select name, brief, points, tag from pilot.idea_options order by id")).rows;
    assert.equal((await on()).length, 15);
    assert.equal((await on()).filter((i) => i.tag === "customer").length, 3);
    const brief = file.ideas.find((i) => i.brief)!.brief!;
    const change = (name: string, more: object) => ({ ideas: file.ideas.map((i) => (i.name === name ? { ...i, ...more } : i)) });
    assert.deepEqual(await newOptions(db, month, change("Value check", { brief })), { ideas: 15, briefs: 3 });
    assert.equal((await on()).length, 15);
    assert.deepEqual((await on()).find((i) => i.name === "Value check")!.brief, brief);
    for (const [more, why] of [[{ value_score: 99 }, /value score/], [{ says: "Something else." }, /wording/], [{ brief: { ...brief, pitch: "" } }, /not whole: pitch/], [{ brief: { ...brief, tools: [{ name: "A", what: "B", link: "http://example.com" }] } }, /not whole: tools/], [{ signal: "Nothing" }, /not on the page/]] as const)
      await assert.rejects(newOptions(db, month, change("Value check", more)), why);
    await assert.rejects(newOptions(db, month, change("Customer map 1", { says: "As PwC does it." })), /consulting firm/);
    await assert.rejects(newOptions(db, month, { ideas: file.ideas.filter((i) => i.name !== "Value check") }), /not in the file/);
    const { rows: [firm] } = await db.query<{ url: string }>("select url from tracker.source where lane = 'person_only' limit 1");
    await assert.rejects(newOptions(db, month, change("Value check", { brief: { ...brief, not_proven_link: `${new URL(firm!.url).origin}/report` } })), /only the owner reads/);
    assert.deepEqual((await on()).find((i) => i.name === "Value check")!.brief, brief, "a refused file changes nothing");
  } finally {
    await close();
  }
});

test("A visitor's ideas run from the strongest proof, and a copied brief keeps every source", () => {
  assert.deepEqual(byProof([{ points: null, n: 1 }, { points: 40, n: 2 }, { points: null, n: 3 }, { points: 65, n: 4 }]).map((i) => i.n), [4, 2, 1, 3]);
  const text = briefText({ name: "Idea", says: "What it does.", brief: {
    pitch: "Why.", figures: [{ figure: "12%", meaning: "less waiting" }], results: [{ who: "A firm", what: "It worked.", told_by: "Told by the seller", link: "https://example.com/r" }], not_proven: "It was small.", not_proven_link: null,
    how: ["Start small."], areas: [{ name: "Area", what: "Look." }], tools: [{ name: "Tool", what: "Free.", link: "https://example.com/t" }], search_words: ["one", "two"], start_here: "Ask.", discuss: ["Who?"],
  } });
  for (const line of ["Idea\nWhat it does.", "- 12% less waiting", "- A firm: It worked. (Told by the seller) https://example.com/r", "What this does not prove: It was small.\n", "- Tool: Free. https://example.com/t", "Words to search: one, two", "- Who?"]) assert.ok(text.includes(line), line);
});

test("The line on a best idea comes from the visitor's own list", () => {
  const list = [{ name: "A", points: 65 }, { name: "B", points: 56 }, { name: "C", points: 56 }, { name: "D", points: null }];
  assert.deepEqual(list.map((_, n) => standingOf(list, n)), ["First of yours, 9 points ahead of B.", "9 points behind A.", "Level with B.", null]);
  assert.equal(standingOf([list[1]!, list[3]!], 0), "First of yours. It is the only one with a score.");
  assert.equal(standingOf([list[1]!, list[2]!], 0), "First of yours, level with C.");
  assert.equal(standingOf([list[0]!], 0), null);
});
