import type { Metadata } from "next";
import Link from "next/link";
import { Foot, Header } from "../../../components/shell.tsx";
import { Sky } from "../../../components/sky.tsx";
import { getSources, type DeskSource } from "../../../lib/desk.ts";
import { requireOwner } from "../../../lib/require-owner.ts";
import { count as inWords, fullDate, list, shortDate } from "../../../lib/words.ts";
import { clearSource, markSource } from "../actions.ts";
import { Find, Terms } from "./terms.tsx";
import "../../omr.css";
import "./sources.css";
import "../../extra.css";

export const metadata: Metadata = { title: { absolute: "Sources | On My Radar" } };

type How = NonNullable<DeskSource["how"]>;
const GROUPS: [How, string, string, string][] = [
  ["automatic", "Automatic", "Read automatically", "Open data, official sites and feeds"],
  ["start", "When you press Start", "Read when you press Start", "You cleared these, for private use only"],
  ["you", "You read", "Only you read these", "Their terms do not clearly allow machines"],
  ["off", "Switched off", "Switched off for now", "Agreed, but each one needs something first"],
];
const DONE: Record<string, string> = {
  stop: "Stopped from the next run. What we already found stays on the site.", resume: "We read it again from the next run.", terms_same: "Checked today. It is good for another 92 days.", terms_changed: "Stopped until the terms are checked again. What we already found stays on the site.",
  withdraw: "Permission withdrawn. Only you read it again.", cleared: "Cleared. From the next run we may read the pages you pick from it.", saved: "Saved.",
};
const PROBLEMS: Record<string, string> = { three: "Nothing was changed. Fill in all three first.", future: "Nothing was changed. That date is in the future.", gone: "That source is no longer there.", failed: "It could not be saved. Try again, and tell Claude if it keeps happening." };
const DAY = 86_400_000;

const state = (s: DeskSource): [string, boolean] =>
  s.terms_changed ? [s.how === "off" ? "Terms changed" : "Stopped, terms changed", true] : s.stopped_on ? ["Stopped by you", true]
    : s.permission_by ? ["Cleared by you, with permission", true] : [s.terms_checked ? `Checked ${shortDate(s.terms_checked)}` : "Not checked yet", false];

export default async function Sources({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireOwner();
  const asked = await searchParams;
  const pick = (name: string) => (typeof asked[name] === "string" ? (asked[name] as string) : "");
  const all = (await getSources()) ?? [];
  const how = GROUPS.find(([id]) => id === pick("how"))?.[0] ?? "automatic", q = pick("q").trim().slice(0, 60);
  const [, , title, about] = GROUPS.find(([id]) => id === how)!;
  const shown = all.filter((s) => (q ? s.name.toLowerCase().includes(q.toLowerCase()) : s.how === how));
  // Only sources a machine reads need their terms looked at again. The desk speaks up two weeks before.
  const checks = all.filter((s) => (s.how === "automatic" || s.how === "start") && !s.stopped_on && !s.terms_changed && s.check_by).sort((a, b) => a.check_by!.localeCompare(b.check_by!));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date());
  const soon = checks.filter((s) => Date.parse(s.check_by!) - Date.parse(today) <= 14 * DAY);
  const joined = all.filter((s) => s.found_by === "scout" && s.is_new && s.basis);
  return (
    <div className="omr on-sources"><div className="pg"><main><section className="desk dk"><Sky of="sources" /><Header here="/desk" motion={false} />
      <div className="w">
        <Link className="bk0" href="/desk" prefetch={false}>← Owner’s desk</Link>
        <div className="dtop sr"><h1>Sources</h1><p className="in">What we read, and what its terms allow</p></div>
        <div className="gr4" role="group" aria-label="How each source is read">{GROUPS.map(([id, name]) => <Link key={id} href={`/desk/sources?how=${id}`} scroll={false} prefetch={false} className={!q && id === how ? "on" : undefined} aria-current={!q && id === how ? "true" : undefined}><b>{all.filter((s) => s.how === id).length}</b><span>{name}</span></Link>)}</div>
        <div className="sheet">
          <div className="shd">
            <div><h2>{q ? "Search" : title}</h2><p className="in" role={q ? "status" : undefined}>{q ? `${shown.length} ${shown.length === 1 ? "source" : "sources"} found, in every group` : how === "start" ? about.replace("these", `these ${inWords(shown.length).toLowerCase()}`) : about}</p></div>
            <Find q={q} how={how} />
          </div>
          <p className="nxt">{soon.length ? <><strong>Check {soon.length === 1 ? "one" : soon.length} now.</strong> The terms of {list(soon.map((s) => s.name))} need another look by {fullDate(soon[0]!.check_by!)}.</> : <><strong>Nothing to check today.</strong> {checks[0] && `The first terms need another look by ${fullDate(checks[0].check_by!)}. The desk reminds you two weeks before.`}</>} If a check is more than 92 days old, we stop reading that source.</p>
          {shown.map((s) => <Source key={s.id} source={s} group={q ? GROUPS.find(([id]) => id === s.how)?.[1] : undefined} open={pick("open") === s.id} said={pick("open") === s.id ? { done: DONE[pick("done")], problem: PROBLEMS[pick("problem")] ?? (pick("problem") ? PROBLEMS.failed : undefined) } : {}} />)}
          {!shown.length && <p className="non" role="status">No source has that name. You can add a link on the desk.</p>}
          <p className="mu sm ftn">New publishers found by the weekly search join “Automatic” only when their terms clearly allow it. They are marked “New” with the exact line we relied on. {joined.length ? `${joined.length} joined lately.` : "None has joined yet."}</p>
          <p className="mu sm" style={{ marginTop: 8 }}>All of this holds while On My Radar is private and earns nothing. Before that changes, every source you cleared is checked again. This is our reading of the terms, not legal advice.</p>
        </div>
      </div>
    </section></main><Foot /></div></div>
  );
}

function Source({ source: s, group, open, said }: { source: DeskSource; group?: string; open: boolean; said: { done?: string; problem?: string } }) {
  const [words, changed] = state(s);
  const Mark = ({ what, children }: { what: string; children: string }) => <form action={markSource}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="how" value={s.how ?? "automatic"} /><button className={what === "resume" ? "ob on" : "ob"} name="what" value={what}>{children}<span className="read">: {s.name}</span></button></form>;
  const read = s.how === "automatic" || s.how === "start";
  return (
    <details className="src" id={open ? "message" : undefined} open={open}>
      <summary><span><h3>{s.name}{s.is_new && <em className="mu"> New</em>}</h3>{s.covers && <small>{s.covers}</small>}</span><span className={changed ? "stt ch" : "stt"}>{group && `${group}. `}{words}</span></summary>
      <div className="sin">
        <dl>
          <dt>What the terms say</dt><dd>{s.terms_say ?? "Nobody has written this down yet."}</dd>
          {s.how_we_keep && <><dt>How we keep to it</dt><dd>{s.how_we_keep}</dd></>}
          {s.needs_first && <><dt>What it needs first</dt><dd>{s.needs_first}</dd></>}
          {s.permission_by && <><dt>Permission</dt><dd>{s.permission_by}, {fullDate(s.permission_on!)}. {s.permission_covers}</dd></>}
          {s.basis && s.how !== "you" && !s.permission_by && <><dt>{s.how === "off" ? "Agreed because" : "Why we may read it"}</dt><dd>{s.found_by === "scout" ? `“${s.basis}”` : s.basis}</dd></>}
          {read && !s.connected && !s.permission_by && <><dt>Not connected yet</dt><dd>It is agreed, but nothing reads it by itself until its reader is built.</dd></>}
          <dt>Last looked at</dt><dd>{s.terms_checked ? fullDate(s.terms_checked) : "Never"}</dd>
        </dl>
        <div className="rowb">
          {s.terms_url && (s.how === "you" ? <a className="ob" href={s.terms_url} target="_blank" rel="noopener noreferrer">Open the terms&nbsp;<span aria-hidden="true">↗</span><span className="read"> of {s.name}, in a new tab</span></a>
            : <Terms href={s.terms_url} name={s.name} page={/github\.com\/HackerNews|datahub|azure-dev-docs|openalex|epoch\.ai/.test(s.terms_url)}>
              <Mark what="terms_same">{s.terms_changed ? (s.how === "off" ? "Checked, we can use it" : "Checked, read it again") : "Terms are still the same"}</Mark>
              {!s.terms_changed && <Mark what="terms_changed">Terms have changed</Mark>}
            </Terms>)}
          {read && !s.terms_changed && <Mark what={s.stopped_on ? "resume" : "stop"}>{s.stopped_on ? "Start reading it again" : "Stop reading it"}</Mark>}
          {s.permission_by && <Mark what="withdraw">Withdraw clearance</Mark>}
          {s.how === "you" && s.may_ask && <details className="opens-a" open={Boolean(said.problem)}><summary className="ob">Let us read it for you<span className="read">: {s.name}</span></summary></details>}
        </div>
        {s.how !== "you" && s.terms_url && <p className="sm mu first" style={{ marginTop: 12 }}>Open this first. Then you can say if the terms have changed.</p>}
        {s.how === "you" && s.may_ask && <form className="cl0 if-a" action={clearSource}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="how" value="you" />
          <p><strong>Only with the company’s written permission</strong></p>
          <label>Who gave it<input name="who" required maxLength={200} placeholder="Name and role at the company" autoComplete="off" /></label>
          <label>Date they gave it<input name="on" type="date" required /></label>
          <label>What it covers<input name="covers" required maxLength={500} placeholder="Such as its news page, monthly" autoComplete="off" /></label>
          <div className="rowb" style={{ marginTop: 8 }}><button className="bt">Clear it</button></div>
        </form>}
        {s.how === "you" && !s.may_ask && <p className="sm mu" style={{ marginTop: 14 }}>This one always stays with you, so there is nothing to clear.</p>}
        {(said.done || said.problem) && <p className={said.problem ? "ok bad" : "ok"} role={said.problem ? "alert" : "status"}>{said.problem ?? said.done}</p>}
      </div>
    </details>
  );
}
