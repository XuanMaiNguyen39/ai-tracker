import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Label, Outside, Words } from "../../components/marks.tsx";
import { Page } from "../../components/page.tsx";
import { getDeskWork, type DeskItem, type DeskRun, type DeskText } from "../../lib/desk.ts";
import { getDesk } from "../../lib/read.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import { displayPoints, LABELS } from "../../lib/scoring.ts";
import { count, figureText, fullDate, monthYear, READER_WORDS, TOPIC_NAMES, type Figures, type Reader, type Topic } from "../../lib/words.ts";
import { finishMonth, review } from "./actions.ts";

export const metadata: Metadata = { title: "Owner’s desk" };

const DONE: Record<string, string> = { accepted: "Accepted.", lowered: "Lowered. The first score stays on record.", rejected: "Rejected. Readers no longer see it, and it stays on record.", month: "The month is finished and locked." };
const PROBLEMS: Record<string, string> = {
  reason: "Nothing was changed. Give a reason when you lower or reject.", label: "Nothing was changed. Choose a label below the one it has now.", running: "The month is still open, because a run for it has not finished.",
  finished: "This month was already finished.", gone: "Nothing was changed. That entry is no longer there.", sure: "The month is still open. Tick the box to confirm first.", failed: "It could not be saved. Try again, and tell Claude if it keeps happening.",
};
const STATES: Record<string, string> = { running: "Running", waiting: "Collected, waiting for the agents", finished: "Finished", stopped: "Stopped", failed: "Failed" };
const KINDS: Record<string, string> = { automatic: "Open sources", one_click: "Sources you cleared", reading: "Your reading", search: "Weekly search", alert: "Daily watch", baseline: "2026 baseline" };
const TEXTS: Record<DeskText["kind"], string> = { advice: "Advice", topic_reading: "Topic", idea: "Idea", skill: "Skill" };

/** The three decisions. Lowering shows only where there is a label to lower. */
function Decide({ kind, id, name, label }: { kind: string; id: string | number; name: string; label?: DeskItem["label"] }) {
  const lower = label ? LABELS.slice(0, LABELS.indexOf(label)).reverse() : [];
  return (
    <div className="decide">
      <form action={review}><input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} /><button className="btn" name="decision" value="accepted">Accept<span className="sr"> {name}</span></button></form>
      <details>
        <summary className="link">{lower.length ? "Lower or reject" : "Reject"}<span className="sr"> {name}</span></summary>
        <form action={review} className="why">
          <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} />
          <label>Your reason<input name="reason" required maxLength={500} autoComplete="off" /></label>
          {lower.length > 0 && <label>Lower to<select name="label">{lower.map((l) => <option key={l}>{l}</option>)}</select></label>}
          <div className="on">
            {lower.length > 0 && <button className="link" name="decision" value="lowered">Lower</button>}
            <button className="link" name="decision" value="rejected">Reject</button>
          </div>
        </form>
      </details>
    </div>
  );
}

const Entry = ({ item: i, figures }: { item: DeskItem; figures: Figures }) => (
  <li>
    <h3>{i.held_back ? i.title : <Link href={`/items/${i.id}`} prefetch={false}>{i.title}</Link>}</h3>
    <p className="st"><span>{i.organisation}, {fullDate(i.event_date)}</span>{!i.held_back && <Label label={i.label} points={i.points} />}</p>
    {i.held_back && <p className="brick">{i.held_back}</p>}
    {i.held_reason && <p className="m">Held at Promising. {i.held_reason}.</p>}
    <p><Words text={i.whats_new} figures={figures} /></p>
    <details>
      <summary className="link">See the evidence ({i.evidence?.length ?? 0})<span className="sr"> for {i.title}</span></summary>
      {i.evidence?.map((e) => (
        <div key={e.id} className="proof">
          <p>{e.figure && <strong>{figureText(e.figure, e.unit)}. </strong>}{e.finding}</p>
          {e.passage && <p className="m">The source says: “{e.passage}”</p>}
          <p className="s">{e.publisher}{e.direction === "contradicts" && ", disagrees"}{e.url && <>. <Outside href={e.url}>Open the source</Outside></>}</p>
        </div>
      ))}
    </details>
    <Decide kind="item" id={i.id} name={i.title} label={i.label} />
  </li>
);

/** Long lists start closed, so what needs a decision most stays in view. */
const Group = ({ title, note, children, n, open }: { title: string; note: string; children: React.ReactNode; n: number; open?: boolean }) =>
  n === 0 ? null : <details className="group" open={open}><summary><span className="h3 sf">{title} ({n})</span></summary><p className="m">{note}</p><ul className="do">{children}</ul></details>;

const Health = ({ run: r }: { run: DeskRun }) => {
  const missed = r.sources?.filter((s) => s.result !== "read") ?? [];
  return (
    <li>
      <p><strong>{KINDS[r.kind] ?? r.kind}, {monthYear(r.month)}.</strong> {STATES[r.state] ?? r.state}.</p>
      {r.step && (r.state === "stopped" || r.state === "failed" || r.state === "running") && <p className={r.state === "running" ? "m" : "brick"}>{r.step}</p>}
      <p className="s m">{(r.sources?.length ?? 0) - missed.length} of {r.sources?.length ?? 0} sources read. {r.documents} documents, {r.unread} not read. {r.sessions} agent tasks, {r.refused_answers} answers refused. ${(r.cents / 100).toFixed(2)} spent of ${(r.cap_cents / 100).toFixed(0)}.</p>
      {missed.map((s) => <p key={s.name} className="s">{s.name}: {s.reason}</p>)}
    </li>
  );
};

export default async function Desk({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireOwner();
  const [data, work, asked] = await Promise.all([getDesk(), getDeskWork(), searchParams]);
  if (!data) notFound();
  const { issue, sources, figures } = data;
  const firms = sources.filter((s) => s.person_only);
  const done = typeof asked.done === "string" && Object.hasOwn(DONE, asked.done) ? DONE[asked.done] : null;
  const problem = typeof asked.problem === "string" && Object.hasOwn(PROBLEMS, asked.problem) ? PROBLEMS[asked.problem] : null;
  const held = work?.items.filter((i) => i.held_back) ?? [], scored = work?.items.filter((i) => !i.held_back && i.label) ?? [], listed = work?.items.filter((i) => !i.held_back && !i.label) ?? [];
  const texts = work?.texts.filter((t) => t.month === issue.month) ?? [];
  const waiting = held.length + scored.length + listed.length + texts.length;
  const heading = (t: DeskText) => (t.kind === "advice" ? `For ${READER_WORDS[t.heading as Reader].many}` : t.kind === "topic_reading" ? TOPIC_NAMES[t.heading as Topic] : t.heading);
  return (
    <Page path="/desk" issue={null}>
      <h1>Owner’s desk</h1>
      <p className="lede">{monthYear(issue.month)}, in four steps.</p>
      {(done || problem) && <p className="note" role="status">{done ?? problem}</p>}
      {!work && <p className="note">The desk is not connected to the online database yet, so you can look around but not change anything.</p>}
      <ol className="steps">
        <li className="sec c2">
          <div><h2>1. Run the research</h2><p className="gap">The run starts on your Mac, because your Mac does the collecting. Claude gives you the command and the cost first.</p><Link className="link" href="/desk/sources" prefetch={false}>See every source and its rule</Link></div>
          <div>{work?.runs.length ? <ul className="do">{work.runs.map((r) => <Health key={r.id} run={r} />)}</ul> : <p>No run has been recorded yet.</p>}</div>
        </li>
        <li className="sec hair top c2">
          <div><h2>2. Read {count(firms.length).toLowerCase()} {firms.length === 1 ? "firm" : "firms"}</h2><p className="gap">These firms do not allow software to read their reports, so only you read them. A place to write your notes comes next.</p></div>
          <ul className="do">{firms.map((f) => <li key={f.id}><Outside href={f.url}>{f.publisher}</Outside></li>)}</ul>
        </li>
        <li className="sec hair top" id="review">
          <h2>3. Review</h2>
          <p className="gap">{waiting ? `${waiting} ${waiting === 1 ? "entry is" : "entries are"} waiting for you. Readers already see everything except what the checker held back, marked “Not yet reviewed”.` : "Nothing is waiting for you."}</p>
          <Group title="Held back by the checker" note="Readers do not see these. Accept one to show it." n={held.length} open>{held.map((i) => <Entry key={i.id} item={i} figures={figures} />)}</Group>
          <Group title="Scored" note="Check these first: they are on the evidence map or close to it." n={scored.length} open>{scored.map((i) => <Entry key={i.id} item={i} figures={figures} />)}</Group>
          <Group title="Advice, topics, ideas and skills" note="Rejecting one removes it from the pages." n={texts.length}>
            {texts.map((t) => <li key={`${t.kind}${t.id}`}><h3>{heading(t)}</h3><p className="s m">{TEXTS[t.kind]}</p><p><Words text={t.words} figures={figures} /></p><Decide kind={t.kind} id={t.id} name={heading(t)} /></li>)}
          </Group>
          <Group title="New, not scored yet" note="These wait for enough evidence to be judged." n={listed.length}>{listed.map((i) => <Entry key={i.id} item={i} figures={figures} />)}</Group>
        </li>
        <li className="sec hair top c2" id="finish">
          <div><h2>4. Finish the month</h2><p className="gap">Finishing locks {monthYear(issue.month)} as readers see it now. It cannot be undone. Anything not reviewed stays marked “Not yet reviewed”.</p></div>
          {issue.frozen_at ? <p>This month is finished.</p> : !work ? <p>This month is still open.</p> : (
            <form action={finishMonth} className="why">
              <input type="hidden" name="month" value={issue.month} />
              <label className="tick"><input type="checkbox" name="sure" value="yes" required /> I have finished with {monthYear(issue.month)}{waiting > 0 && `, and ${waiting} not yet reviewed`}</label>
              <button className="btn">Finish the month</button>
            </form>
          )}
        </li>
      </ol>
      <form action="/auth/sign-out" method="post" className="sec hair top"><button className="link">Sign out</button></form>
    </Page>
  );
}
