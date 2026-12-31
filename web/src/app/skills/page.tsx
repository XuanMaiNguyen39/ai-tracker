import type { Metadata } from "next";
import { MACHINE } from "../../components/figures.ts";
import { Clouds, Foot, Header, Sky } from "../../components/shell.tsx";
import { SkillChart } from "../../components/skills.tsx";
import { getSkills } from "../../lib/read-skills.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import { BASIS, checkDue, STRENGTH, type Certification, type SkillPage } from "../../lib/skills.ts";
import { fullDate } from "../../lib/words.ts";
import "../omr.css";
import "./skills.css";

export const metadata: Metadata = { title: { absolute: "Skills | On My Radar" } };
const Out = ({ to, children }: { to: string; children: React.ReactNode }) => <a href={to} rel="noreferrer">{children}</a>;

export default async function Skills() {
  await requireOwner();
  const data = await getSkills();
  if (!data) return <div className="omr skills"><main><section className="first-view" data-done><Header here="/skills" /><div className="w empty"><h1>Skills</h1><p>No skills yet. They arrive with the first monthly update.</p></div></section><Clouds /></main><Foot /></div>;
  const { human, themes, technical, links, rows, certifications } = data;
  const open = certifications.filter((c) => c.status !== "restricted"), limited = certifications.filter((c) => c.status === "restricted");
  const sources = [...new Map(human.flatMap((h) => h.details).map((d) => [d.source_url, d.source_name]))];
  return (
    <div className="omr skills">
      <main>
        <SkillChart {...{ human, themes, technical, links }} header={<><Sky seed={11} /><Header here="/skills" /></>} />
        <Clouds />
        <section className="w part">
          <h2>Human skills</h2><p className="for-all">For everyone, in any job</p>
          <div className="human-rows">{human.map((h, n) => (
            <details key={h.id} open={!n}>
              <summary><h3>{h.name}</h3><span>{h.explanation}</span>{h.stressed.length > 0 && <span className="stressed">Stressed by this month’s signals</span>}</summary>
              <p className="full-name">{h.full_name}</p>
              {h.stressed.length ? <ul className="signals-behind">{h.stressed.map((s) => <li key={s.signal + s.reason}><b>{s.signal}:</b> {s.fact}. {s.reason}</li>)}</ul> : <p className="signals-behind">No signal stresses this yet.</p>}
              <div className="details">{h.details.map((d) => (
                <article key={d.id}><h4>{d.name}</h4><div>{d.figure && <p className="figure">{d.figure}</p>}<p>{d.found}</p></div><p><strong>First step:</strong> {d.first_step}</p><p className="weight"><strong>{BASIS[d.basis].name}</strong> {BASIS[d.basis].what} <Out to={d.source_url}>Read the source</Out></p></article>
              ))}</div>
            </details>
          ))}</div>
          <details className="more"><summary>Where does this come from?</summary><p>The five skills are always here. When our signals stress one, we say so. The links to themes are our reading, not a measurement. Human skills are also called soft skills.</p>
            <p>Sources: {sources.map(([url, name], n) => <span key={url}>{n > 0 && (n === sources.length - 1 ? " and " : ", ")}<Out to={url}>{name}</Out></span>)}. Surveys show what employers say, not what they do.</p></details>
        </section>
        <Clouds up />
        <section className="dark-part"><Sky seed={5} /><div className="w">
          <h2>AI and people</h2><p className="under-title">What AI does well, and what people decide</p>
          <div className="versus">
            <div className="half"><svg viewBox="10 26 244 250" fill="#8fa2e6" aria-hidden="true">{MACHINE.map(([x, y, size, o], n) => <rect key={n} x={x - size / 2} y={y - size / 2} width={size} height={size} rx="1" opacity={o / 100} />)}</svg><b>AI does well</b></div>
            <ul>{rows.map((r) => <li key={r.id}><h3>{r.area}</h3><p className="does"><span className="sr">AI does well: </span>{r.ai_does}</p><p className="decides"><span className="sr">People decide: </span>{r.people_decide}</p></li>)}</ul>
            <div className="half people"><svg viewBox="0 0 230 336" fill="#ffd98a" aria-hidden="true"><use href="#person-dots" transform="matrix(-1 0 0 1 230 0)" /></svg><b>People decide</b></div>
          </div>
          <p className="careful">People can miss AI’s mistakes too, so check with care.</p>
          <details className="more"><summary>Where does this come from?</summary><p>This shows what people should keep, not that people are better. In several tests AI scored higher, and working together is not always better either.</p>
            <div className="says">{rows.map((r) => <p key={r.id}><strong>{r.area}.</strong> {r.disagreement} {r.sources.map((s) => <span key={s.url} className="origin"><Out to={s.url}>{s.name}</Out> {s.side === "disagrees" ? "(points the other way)" : ""} </span>)}</p>)}</div></details>
        </div></section>
        <Clouds />
        <section className="w part">
          <h2>Technical skills</h2><p className="under-title">For a specific job or tool</p>
          {technical.length ? <div className="cards" data-many={technical.length}>{technical.map((s) => (
            <article key={s.id}>
              <div><h3>{s.name}</h3><Themes ids={s.themes} themes={themes} /></div>
              <div>{s.figure && <p className="figure">{s.figure}</p>}<p>{s.found}</p><p className="behind">Based on: {s.on.join(", ")}</p></div>
              <div className="do-this"><p><strong>First step</strong>{s.first_step}</p><p><strong>Then practise</strong>{s.practice}</p><p className="strength"><strong>Evidence: {STRENGTH[s.strength].name}</strong>{STRENGTH[s.strength].what}</p></div>
            </article>
          ))}</div> : <p className="none">No technical skill has enough evidence this month.</p>}
        </section>
        {certifications.length > 0 && <section className="w part last">
          <h2>Certifications</h2><p className="under-title">Exams and courses worth taking now</p>
          <details className="more"><summary>How did we choose these?</summary><p>Each one matches a theme with current signals. As far as we could check, anyone can take the ones in the first list.</p></details>
          <div className="exams">{open.map((c) => <article key={c.id}><Themes ids={[c.theme_id]} themes={themes} /><h3>{c.name}</h3><p><strong>{c.provider}.</strong> {c.for_whom}</p><p className="quiet">Why now: {c.why_now}</p><Status c={c} />{c.url && <Out to={c.url}>See the certification</Out>}</article>)}</div>
          {limited.length > 0 && <div className="limited"><div><h3>Only for some people</h3><p>You need to meet a condition before you can take these.</p></div>{limited.map((c) => <div key={c.id}><h3>{c.name}</h3><p><strong>{c.provider}.</strong> {c.what_to_know}</p><Status c={c} />{c.url && <Out to={c.url}>See who can take it</Out>}</div>)}</div>}
        </section>}
      </main>
      <Foot />
    </div>
  );
}

const Themes = ({ ids, themes }: { ids: string[]; themes: SkillPage["themes"] }) => <>{ids.map((id) => { const t = themes.find((x) => x.id === id); return t && <p key={id} className="theme-name"><i style={{ background: `var(--${t.area_id})` }} />{t.name}</p>; })}</>;
const NAMES: Record<Certification["status"], string> = { open: "Open.", restricted: "Open to some.", retiring: "Being retired." };
const Status = ({ c }: { c: Certification }) => <p className="quiet">{NAMES[c.status]} {c.last_checked ? `Checked ${fullDate(c.last_checked)}.` : "Not checked yet."}{c.last_checked && checkDue(c.last_checked, new Date().toISOString().slice(0, 10)) && " Check due."}</p>;
