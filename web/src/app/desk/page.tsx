import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Foot, Header, Sky } from "../../components/shell.tsx";
import { getDesk, isRead, LEVEL_NAMES, LEVELS, movedThemes, stateOf, type Chance, type Desk, type DeskSignal, type Find, type Proposal, type Reading } from "../../lib/desk.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import { addMonths, count as inWords, figureText, fullDate, list, monthName, monthYear } from "../../lib/words.ts";
import { addLink, carry, decideFind, decideTheme, finishMonth, judge, pauseAdding, putBack, startMonth, stopPublisher, takeOut } from "./actions.ts";
import { NoteForm, PickSource } from "./keep.tsx";
import "../omr.css";
import "./desk.css";

export const metadata: Metadata = { title: { absolute: "Owner’s desk | On My Radar" } };

const STEPS = [["start", "Start", "Begin the month"], ["read", "Read", "Sources only you can read"], ["review", "Review", "Check what we found"], ["finish", "Finish", "Close the month"]] as const;
const TABS = [["signals", "Signals"], ["chances", "Chances"], ["themes", "Themes"], ["finds", "New finds"]] as const;
type Step = (typeof STEPS)[number][0];
type Tab = (typeof TABS)[number][0];

const DONE: Record<string, string> = {
  started: "The month has begun, and your reading list is ready.", note: "Saved.", skipped: "Skipped. It counts as unread.", nothing: "Noted: nothing new there.", accepted: "Accepted.", lowered: "Lowered. The first rating stays on record.",
  rejected: "Rejected. Readers no longer see it, it stays on record, and any chance it moved has been worked out again.", out: "Taken out, and the chance has been worked out again.", back: "Put back, and the chance has been worked out again.",
  theme: "Approved.", kept: "Kept as it is.", find: "Saved.", paused: "Paused. New publishers now wait for you.", resumed: "New publishers can join by themselves again.", stopped: "Stopped from the next run. What we already found stays on the site.", resumedSource: "We read it again from the next run.",
  carried: "Added to next month.", uncarried: "Taken off next month’s list.", link: "Added. Choose below how it should be read.", closed: "The month is closed and fixed.", saved: "Saved.",
};
const PROBLEMS: Record<string, string> = {
  reason: "Nothing was changed. Give a reason first.", label: "Nothing was changed. Choose a level below the one it has now.", running: "The month is still open, because a run for it has not finished.", closed: "Nothing was changed. That month is already closed.", decided: "You had already decided on this one.",
  start: "Press Start first, so your notes have a month to go to.", parts: "Kept as a draft. Fill in every part to finish it.", future: "That date is in the future.", used: "That note is already in use, so it cannot change.", barred: "Its terms do not allow a machine to read it. You can read it yourself.",
  unchecked: "Its terms have to be checked before we follow it. You can read this one yourself.", link: "That does not look like a link. It should start with https://", twice: "That link is here already.", twelve: "Twelve themes is the most. One has to leave first.", early: "That month has not begun yet.",
  sure: "The month is still open. Tick the box first.", gone: "Nothing was changed. That entry is no longer there.", failed: "It could not be saved. Try again, and tell Claude if it keeps happening.",
};

const to = (step: Step, more = "") => `/desk?step=${step}${more}`;
const count = (n: number) => inWords(n).toLowerCase();
const sentence = (text: string) => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const Hidden = ({ values }: { values: Record<string, string | number> }) => <>{Object.entries(values).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}</>;

export default async function DeskPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireOwner();
  const asked = await searchParams;
  const pick = (name: string) => (typeof asked[name] === "string" ? (asked[name] as string) : "");
  const data = await getDesk();
  if (!data) return <Shell><h1>Owner’s desk</h1><p className="under">The desk is not set up in this database yet.</p></Shell>;

  const step: Step = STEPS.find(([id]) => id === pick("step"))?.[0] ?? "start";
  const tab: Tab = TABS.find(([id]) => id === pick("tab"))?.[0] ?? "signals";
  const { month, reading, signals } = data;
  const done: Record<Step, boolean> = { start: month.started, read: month.started && reading.length > 0 && reading.every(isRead), review: month.started && !signals.length && !data.proposals.some((p) => p.decision === "waiting") && !data.finds.some((f) => f.decision === "waiting"), finish: false };
  const at = STEPS.findIndex(([id]) => id === step);
  const said = DONE[pick("done")];
  const note = reading.find((r) => r.id === pick("source"));
  const missing = note?.draft ? ([["title", "the title"], ["published", "the date"], ["what_they_found", "what they found"], ["how_they_know", "how they know"], ["why_it_matters", "why it matters"]] as const).filter(([part]) => !note[part]?.trim()).map(([, name]) => name) : [];
  const problem = pick("problem") === "parts" && missing.length ? `Kept as a draft. Still missing: ${list(missing)}.` : PROBLEMS[pick("problem")];
  return (
    <Shell>
      <div className="top"><h1>Owner’s desk</h1><p className="under">{monthYear(month.month)}, in four steps. Only you see this</p></div>
      <nav className="steps" aria-label="Four steps">{STEPS.map(([id, name, what], n) => <Link key={id} href={to(id)} scroll={false} prefetch={false} className={id === step ? "here" : done[id] ? "done" : undefined} aria-current={id === step ? "step" : undefined}><i>{n + 1}</i><strong className="sf">{name}</strong><small>{what}</small>{done[id] && <span className="sr">, done</span>}</Link>)}</nav>
      <div className="paper" id="message">
        {(said || problem) && <p className={problem ? "said bad" : "said"} role={problem ? "alert" : "status"}>{problem ?? said}</p>}
        {step === "start" && <Start data={data} />}
        {step === "read" && <Read data={data} id={pick("source")} />}
        {step === "review" && <Review data={data} tab={tab} />}
        {step === "finish" && <Finish data={data} />}
        <div className="onward">
          {at > 0 ? <Link className="soft" href={to(STEPS[at - 1]![0])} scroll={false} prefetch={false}>Back</Link> : <span />}
          {at < 3 && <Link className="soft" href={to(STEPS[at + 1]![0])} scroll={false} prefetch={false}>Next: {STEPS[at + 1]![1]}</Link>}
        </div>
      </div>
      <div className="always"><span>Any time:</span>
        <details open={pick("link") === "open"}><summary>Add a link you found</summary>
          <form className="paper small" action={addLink}>
            <label className="field"><strong>Link</strong><input name="link" type="url" required maxLength={2000} placeholder="https://" autoComplete="off" /></label>
            <label className="field"><strong>Why it caught your eye</strong><small>One line is enough</small><input name="note" required maxLength={500} autoComplete="off" /></label>
            <button className="soft">Add it to this month</button>
          </form>
        </details>
        <Link href="/desk/sources" prefetch={false}>See every source and its terms</Link>
      </div>
    </Shell>
  );
}

const Shell = ({ children }: { children: ReactNode }) => (
  <div className="omr desk"><main className="dark-part"><Sky seed={7} /><Header here="/desk" /><div className="w">{children}</div></main><Foot /></div>
);

// 1. Start ------------------------------------------------------------------------------------------------------
const RUN_STATES: Record<string, string> = { running: "being read now", waiting: "read, and waiting for the agents", finished: "done", stopped: "stopped", failed: "stopped by a fault" };
function Start({ data: { month, reading, runs } }: { data: Desk }) {
  const now = reading.filter((r) => r.read_every !== "month").length, always = reading.length - now, name = monthName(month.month);
  const every = `${count(always)[0]!.toUpperCase()}${count(always).slice(1)} ${always === 1 ? "comes" : "come"} every month${now ? `, and ${count(now)} ${now === 1 ? "is" : "are"} due now` : ""}`;
  return (
    <>
      <h2>Start</h2><p className="under">One button starts the {monthYear(month.month)} run</p>
      <div className="halves">
        <div>
          <p>We read every source that allows it, then sort, check and score what we find. You can read your own sources while it works.</p>
          <form action={startMonth}><button className="strong" disabled={!month.may_start}>{month.started ? `${name} run started` : `Start the ${name} run`}</button></form>
          <p className="quiet">{month.may_start ? "Pressing twice is safe. It never starts a second run." : `You can start it from ${fullDate(month.month)}.`}</p>
          {month.started && <div className="said" role="status">
            {runs.length ? runs.map((r) => <p key={r.kind}>{r.kind === "automatic" ? "Open sources" : "Sources you cleared"}: {RUN_STATES[r.state]}. {plural(r.documents, "document")} found.</p>)
              : <p>{name} has begun. Reading the open sources happens on your Mac, so tell Claude when it may begin. We will show here when it is done.</p>}
          </div>}
        </div>
        <ul className="numbers">
          <li><b className="sf">{reading.length}</b><span>{reading.length === 1 ? "source" : "sources"} for you to read, because their terms do not clearly allow machines. {every}</span></li>
          <li><b className="sf">$50</b><span>is the most this month can cost. The run stops before that and tells you</span></li>
          <li><b className="sf">45</b><span>minutes is about what your part should take</span></li>
        </ul>
      </div>
    </>
  );
}

// 2. Read -------------------------------------------------------------------------------------------------------
function Read({ data: { reading, month }, id }: { data: Desk; id: string }) {
  if (!reading.length) return <><h2>Read</h2><p className="under">No source is waiting for you this month</p></>;
  const at = Math.max(0, reading.findIndex((r) => r.id === id));
  const r = reading[at]!;
  // The next one still to do, looking onward first.
  const next = [...reading.slice(at + 1), ...reading.slice(0, at)].find((x) => x.draft !== false);
  const last = r.last_note;
  return (
    <>
      <h2>Read</h2><p className="under">{reading.filter(isRead).length} of {reading.length} done. A skipped source counts as unread</p>
      {!month.started && <p className="said">Press Start first, so your notes have a month to go to.</p>}
      <div className="reading">
        <nav className="names" aria-label="Your sources">{reading.map((x) => <Link key={x.id} href={to("read", `&source=${x.id}`)} scroll={false} prefetch={false} aria-current={x.id === r.id ? "true" : undefined}><span>{x.name}{x.read_every !== "month" && <em> due now</em>}</span><small>{stateOf(x)}</small></Link>)}</nav>
        <div>
          <PickSource now={r.id} options={reading.map((x) => ({ id: x.id, name: x.name, state: stateOf(x) }))} />
          <div className="line"><h3>{r.name}</h3><a className="soft" href={r.url} target="_blank" rel="noopener noreferrer">Open the site<span className="sr"> of {r.name}, in a new tab</span><span aria-hidden="true">↗</span></a></div>
          <p className="quiet">{last ? <>Your last note, {monthYear(last.month)}: {last.title}. {last.found}</> : month.first_month ? "Last month’s note: none yet, this is your first month." : "Last month’s note: none."}</p>
          <NoteForm key={r.id} saved={r.draft === false}><Hidden values={{ source: r.id, next: next?.id ?? "" }} />
            <div className="pair">
              <label className="field"><strong>Title</strong><small>As printed on the report</small><input name="title" defaultValue={r.title ?? ""} maxLength={200} autoComplete="off" /></label>
              <label className="field"><strong>Date</strong><small>As printed on the report</small><input name="published" type="date" defaultValue={r.published ?? ""} /></label>
            </div>
            <label className="field"><strong>What they found</strong><small>In your own words. Do not paste their text</small><textarea name="found" defaultValue={r.what_they_found ?? ""} maxLength={4000} /></label>
            <label className="field"><strong>How they know</strong><small>Survey size, method or named companies</small><input name="know" defaultValue={r.how_they_know ?? ""} maxLength={1000} autoComplete="off" /></label>
            <label className="field"><strong>Why it matters</strong><small>One sentence is enough</small><input name="why" defaultValue={r.why_it_matters ?? ""} maxLength={1000} autoComplete="off" /></label>
            <details className="private" open={Boolean(r.quote)}><summary>Keep a word-for-word quote</summary><label className="field"><small>Only you see this. It never goes to an agent.</small><textarea name="quote" aria-label="Quote, only for you" defaultValue={r.quote ?? ""} maxLength={4000} /></label></details>
            <div className="line"><button className="strong" name="how" value="note">{next ? "Save and next" : "Save"}</button><button className="soft" name="how" value="nothing_new">Nothing new</button><button className="soft" name="how" value="skipped">Skip</button></div>
          </NoteForm>
        </div>
      </div>
    </>
  );
}

// 3. Review -----------------------------------------------------------------------------------------------------
function Review({ data, tab }: { data: Desk; tab: Tab }) {
  const waiting: Record<Tab, number> = { signals: data.signals.length, chances: 0, themes: data.proposals.filter((p) => p.decision === "waiting").length, finds: data.finds.filter((f) => f.decision === "waiting").length };
  return (
    <>
      <h2>Review</h2><p className="under">{waiting.signals ? `${plural(waiting.signals, "signal")} still ${waiting.signals === 1 ? "needs" : "need"} you. Act now comes first` : "Every signal has been reviewed"}</p>
      <nav className="parts" aria-label="What to review">{TABS.map(([id, name]) => <Link key={id} href={to("review", `&tab=${id}`)} scroll={false} prefetch={false} className="soft" aria-current={id === tab ? "true" : undefined}>{name}{waiting[id] > 0 && ` (${waiting[id]})`}</Link>)}</nav>
      {tab === "signals" && <Signals signals={data.signals} />}
      {tab === "chances" && <Chances chances={movedThemes(data.chances)} month={data.month.month} />}
      {tab === "themes" && <Themes proposals={data.proposals} />}
      {tab === "finds" && <Finds finds={data.finds} paused={data.month.adding_paused} />}
    </>
  );
}

const KINDS = { opportunity: "Opportunity", risk: "Risk", rule: "Rule" };
/** The first ones are open. The rest wait behind one line, so the page stays short. */
function Signals({ signals }: { signals: DeskSignal[] }) {
  if (!signals.length) return <p className="none">Nothing is waiting here.</p>;
  const first = Math.max(6, signals.filter((s) => s.held_back || s.level === "act_now").length);
  return <><ul className="things">{signals.slice(0, first).map((s) => <Signal key={s.id} signal={s} />)}</ul>{signals.length > first && <details className="more"><summary>Show {signals.length - first} more</summary><ul className="things">{signals.slice(first).map((s) => <Signal key={s.id} signal={s} />)}</ul></details>}</>;
}
function Signal({ signal: s }: { signal: DeskSignal }) {
  const lower = s.level ? LEVELS.slice(LEVELS.indexOf(s.level) + 1) : [];
  const About = () => <span className="sr"> {s.title}</span>;
  const why = (id: string) => <label className="field" htmlFor={id}><strong>Why?</strong><input id={id} name="reason" required maxLength={500} autoComplete="off" /><small>Needed before it counts as reviewed.</small></label>;
  return (
    <li>
      <div>
        <h3>{s.kind && <i className={`mark ${s.kind === "rule" ? "law" : s.kind}`} aria-hidden="true" />}{s.title}</h3>
        <p className="mu">{[s.kind && KINDS[s.kind], s.level ? LEVEL_NAMES[s.level] : "Not rated yet"].filter(Boolean).join(". ")}. {s.organisation}, {fullDate(s.event_date)}</p>
        {s.held_back && <p className="held">{s.held_back}</p>}
        {s.evidence && <details className="proofs"><summary>See the evidence<About /></summary>{s.evidence.map((e, n) => <p key={n}>{e.figure && <strong>{figureText(e.figure, e.unit)}. </strong>}{e.finding} <span className="mu">{e.publisher}{e.url && <>. <a href={e.url} target="_blank" rel="noopener noreferrer">Open it<span className="sr"> at {e.publisher}, in a new tab</span></a></>}</span></p>)}</details>}
      </div>
      <div className="choices" role="group" aria-label={s.title}>
        <form action={judge}><Hidden values={{ id: s.id }} /><button className="soft" name="decision" value="accepted">Accept<About /></button></form>
        {lower.length > 0 && <details name={s.id}><summary className="soft">Lower<About /></summary><form className="reasons" action={judge}><Hidden values={{ id: s.id, decision: "lowered" }} />{why(`${s.id}-l`)}<label className="field"><strong>Lower it to</strong><select name="to">{lower.map((l) => <option key={l} value={l}>{LEVEL_NAMES[l]}</option>)}</select></label><button className="strong">Lower it</button></form></details>}
        <details name={s.id}><summary className="soft">Reject<About /></summary><form className="reasons" action={judge}><Hidden values={{ id: s.id, decision: "rejected" }} />{why(`${s.id}-r`)}<button className="strong">Reject it</button></form></details>
      </div>
    </li>
  );
}

const percent = (n: number) => `${Math.round(n * 100)}%`;
function Chances({ chances, month }: { chances: Chance[]; month: string }) {
  if (!chances.length) return <p className="none">No signal has moved a chance this month.</p>;
  return (
    <>
      <p className="quiet">Nobody can type a chance. Take a signal out, and we work it out again.</p>
      <ul className="things">{chances.map((c) => (
        <li key={c.id}>
          <div><h3><i className={`spot ${c.area}`} aria-hidden="true" />{c.name}</h3><p className="mu">{c.enough ? `${monthName(addMonths(month, -1))}, then ${monthName(month)}` : "Too early to say, so readers see no chance yet"}</p></div>
          {c.enough && <p className="move sf"><span>{percent(c.before)}</span><span aria-hidden="true">→</span><span className="sr">to</span>{percent(c.after)}</p>}
          <ul className="behind">{c.signals!.map((s) => (
            <li key={s.id}>
              <span>{s.title} <span className="mu">{s.publisher}. {s.taken_out ? `Taken out: ${sentence(s.reason ?? "")}` : s.applied === null || s.applied === 1 ? "It counts, and moved nothing by itself" : s.applied > 1 ? "Moved it closer" : "Moved it further out"}</span></span>
              {s.taken_out ? <form action={putBack}><Hidden values={{ id: s.id }} /><button className="plain">Put it back<span className="sr">: {s.title}</span></button></form>
                : <details><summary className="plain">Take it out<span className="sr">: {s.title}</span></summary><form className="reasons" action={takeOut}><Hidden values={{ id: s.id }} /><label className="field"><strong>Why?</strong><input name="reason" required maxLength={500} autoComplete="off" /></label><button className="strong">Take it out</button></form></details>}
            </li>))}</ul>
        </li>))}</ul>
    </>
  );
}

function Themes({ proposals }: { proposals: Proposal[] }) {
  if (!proposals.length) return <p className="none">No theme wants to join, merge, split or leave this month. Nothing about a theme changes without your yes.</p>;
  return (
    <ul className="things">{proposals.map((p) => {
      const fresh = p.kind === "joined" ? p.themes : p.kind === "split" ? p.themes.slice(1) : [];
      const full = p.kind === "joined" && p.followed >= 12 && p.decision !== "approved";
      return (
        <li key={p.id}>
          <div>
            <h3>{p.title}</h3><p>{p.reason}</p>
            {fresh.map((t) => <div key={t.name} className="fresh"><p><strong>{t.name}.</strong> Prediction: {t.claim}</p>{t.start !== null && <p><strong>Starting chance: {percent(t.start)}.</strong> {t.reasons}</p>}</div>)}
            {fresh.length > 0 && <p className="quiet">You approve both. It gets a dot once it also has five signals.</p>}
            {full && <p className="held">This would be the thirteenth theme. Twelve is the most, so one has to leave first.</p>}
          </div>
          {p.decision === "approved" ? <p className="mu">Approved by you</p> : (
            <form action={decideTheme}><Hidden values={{ id: p.id }} /><div className="choices" role="group" aria-label={p.title}>
              <button className="soft" name="yes" value="yes" disabled={full}>Approve<span className="sr">: {p.title}</span></button>
              {p.decision === "kept" ? <span className="mu">Not changed, by you</span> : <button className="soft" name="yes" value="no">{fresh.length ? "Not yet" : "Keep as it is"}<span className="sr">: {p.title}</span></button>}
            </div></form>)}
        </li>);
    })}</ul>
  );
}

const CHOICES: Record<string, string> = { follow: "You follow this publisher", read_once: "We read this one", owner_reads: "You read it", dismissed: "Dismissed" };
const TERMS = { unclear: "Its terms do not clearly allow reading by machine, so it waits for you.", barred: "Its terms do not allow reading by machine, so only you could read it.", allowed: "Its terms allow reading by machine." };
function Finds({ finds, paused }: { finds: Find[]; paused: boolean }) {
  return (
    <ul className="things">
      {finds.map((f) => (
        <li key={f.id}>
          <div>
            <h3><a href={f.url} target="_blank" rel="noopener noreferrer">{f.title}<span className="sr">, in a new tab</span></a></h3>
            {f.decided_by === "rule" ? <><p className="mu">{f.publisher} was added automatically this month, because of this line in its terms:</p><p>“{f.terms_clause}”</p></>
              : <p className="mu">{f.publisher !== f.title && `${f.publisher}. `}{sentence(f.reason)} {f.terms_result ? TERMS[f.terms_result] : "Nobody has checked its terms yet."}{f.terms_url && <> <a href={f.terms_url} target="_blank" rel="noopener noreferrer">Read its terms<span className="sr"> in a new tab</span></a></>}</p>}
          </div>
          {f.decided_by === "rule" && f.source_id ? <form action={stopPublisher}><Hidden values={{ id: f.source_id, what: f.stopped ? "resume" : "stop" }} /><button className="soft" aria-pressed={f.stopped}>{f.stopped ? "Stopped. Read it again" : "Stop this publisher"}<span className="sr">: {f.publisher}</span></button></form>
            : f.decision !== "waiting" ? <p className="mu">{CHOICES[f.decision]}</p>
              : <form action={decideFind}><Hidden values={{ id: f.id }} /><div className="choices" role="group" aria-label={f.title}>
                {f.terms_result && f.terms_result !== "barred" && f.terms_url && <button className="soft" name="choice" value="follow">Follow<span className="sr"> {f.publisher}</span></button>}
                {f.terms_result !== "barred" && <button className="soft" name="choice" value="read_once">Read this one<span className="sr">: {f.title}</span></button>}
                <button className="soft" name="choice" value="owner_reads">I will read it<span className="sr">: {f.title}</span></button><button className="soft" name="choice" value="dismissed">Dismiss<span className="sr"> {f.title}</span></button>
              </div></form>}
        </li>))}
      <li><div><h3>Automatic adding</h3><p className="mu">New publishers join by themselves when their terms clearly allow it.</p></div><form action={pauseAdding}><Hidden values={{ paused: paused ? "no" : "yes" }} /><button className="soft" aria-pressed={paused}>{paused ? "Paused. Resume" : "Pause it"}</button></form></li>
    </ul>
  );
}

// 4. Finish -----------------------------------------------------------------------------------------------------
function Finish({ data: { month, reading, signals, chances, unread } }: { data: Desk }) {
  const name = monthName(month.month), next = monthName(addMonths(month.month, 1));
  const closes = new Date(month.closes_at).toLocaleString("en-GB", { timeZone: "Pacific/Auckland", day: "numeric", month: "long" });
  const out = chances.flatMap((c) => c.signals ?? []).filter((s) => s.taken_out).length, missed = reading.filter((r) => !isRead(r)).length;
  const Line = ({ n, children }: { n: number; children: ReactNode }) => <li><b className="sf">{n}</b><span>{children}</span></li>;
  return (
    <>
      <h2>Finish</h2><p className="under">What readers will see once you close {name}</p>
      <div className="halves">
        <div>
          <ul className="numbers">
            <Line n={missed}>{missed === 1 ? "source" : "sources"} not read. {missed === 1 ? "It shows" : "They show"} as “not read this month”</Line>
            <Line n={signals.length}>{signals.length === 1 ? "signal" : "signals"} not reviewed. {signals.length === 1 ? "It shows" : "They show"} as “Not yet reviewed”</Line>
            <Line n={out}>{out === 1 ? "signal" : "signals"} taken out of a chance by you</Line>
            <Line n={unread.length}>{unread.length === 1 ? "document" : "documents"} not read, because the month reached its limit</Line>
          </ul>
          {unread.length > 0 && <details className="unread"><summary>See which {unread.length === 1 ? "one" : count(unread.length)}</summary><p>These don’t carry over unless you add them.</p>
            <ul className="behind">{unread.map((d) => <li key={d.id}><span><a href={d.url} target="_blank" rel="noopener noreferrer">{d.title}<span className="sr">, in a new tab</span></a> <span className="mu">{d.publisher}</span></span><form action={carry}><Hidden values={{ id: d.id, yes: d.added ? "no" : "yes" }} /><button className="plain" aria-pressed={d.added}>{d.added ? "Added. Undo" : `Add to ${next}`}<span className="sr">: {d.title}</span></button></form></li>)}</ul></details>}
        </div>
        <div>
          <p>After this, the {name} page is fixed. Later corrections are added with a date, not hidden.</p>
          <form className="close" action={finishMonth}><Hidden values={{ month: month.month }} />
            <label className="sure"><input type="checkbox" name="sure" value="yes" required /> I am ready. This cannot be undone</label>
            <button className="strong" disabled={!month.in_use}>Close {monthYear(month.month)}</button>
          </form>
          <p className="quiet">If you do nothing, {name} closes by itself on {closes} at 18:00, New Zealand time.</p>
        </div>
      </div>
    </>
  );
}
