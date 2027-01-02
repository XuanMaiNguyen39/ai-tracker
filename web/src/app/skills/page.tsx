import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Clouds } from "../../components/clouds.tsx";
import { MACHINE, PERSON } from "../../components/figures.ts";
import { Foot, Header } from "../../components/shell.tsx";
import { SkillChart } from "../../components/skills.tsx";
import { Sky } from "../../components/sky.tsx";
import { getSkills } from "../../lib/read-skills.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import { BASIS, checkDue, linked, STRENGTH, type Certification, type SkillPage } from "../../lib/skills.ts";
import { fullDate } from "../../lib/words.ts";
import "../omr.css";
import "./skills.css";
import "../extra.css";

export const metadata: Metadata = { title: { absolute: "Skills | On My Radar" } };
const Out = ({ to, as, children }: { to: string; as?: string; children: ReactNode }) => <a href={to} className={as} rel="noreferrer">{children}</a>;
const Page = ({ children }: { children: ReactNode }) => <div className="omr on-skills"><div className="pg"><main>{children}</main><Foot /></div></div>;
const ON_WHITE: Record<string, string> = { people: "#B8541C", business: "#3F56A6", technology: "#1E8562" }, ON_DARK: Record<string, string> = { people: "#EE9560", business: "#8FA2E6", technology: "#5CC09B" };

export default async function Skills() {
  await requireOwner();
  const data = await getSkills();
  const sky = <Sky of="skills" />, header = <Header here="/skills" />;
  if (!data) return <Page><section className="op1 sk1 bn dk a1 a2 a3 a4 a5 a6 end">{sky}{header}<div className="w"><div><h1 className="h1">Skills</h1><p className="in">No skills yet. They arrive with the first monthly update.</p></div></div></section><Clouds from="#10161F" left={-300} /></Page>;
  const { human, themes, technical, links, rows, certifications } = data;
  const open = certifications.filter((c) => c.status !== "restricted"), limited = certifications.filter((c) => c.status === "restricted");
  const sources = [...new Map(human.flatMap((h) => h.details).map((d) => [d.source_url, d.source_name]))];
  const today = new Date().toISOString().slice(0, 10), checked = open.map((c) => c.last_checked).filter((d) => d !== null).sort()[0];
  // The first card fills the row, the next ones come in threes, and the last ones in pairs, so no row has a gap
  const rest = technical.length - 1, pairs = Math.min(rest, [0, 4, 2][rest % 3] ?? 0);
  return (
    <Page>
      <SkillChart {...{ human, themes, technical, links, sky, header }} person={PERSON} />
      <section className="w sec">
        <h2>Human skills</h2><p className="evb">For everyone, in any job</p>
        <div style={{ marginTop: 22 }}>{human.map((h, n) => (
          <details key={h.id} className="hrow" id={`h${n}`} open={!n}>
            <summary><h3>{h.name}</h3><p>{h.explanation}</p>{h.stressed.length ? <span className="now">Stressed by this month’s signals</span> : <span />}</summary>
            <div className="hin"><p className="ful">{h.full_name}</p>
              <div className="str1">{h.stressed.length ? <Stressed by={h.stressed} /> : "No signal stresses this yet."}</div>
              <div className="hsb">{h.details.map((d) => (
                <article key={d.id}><h4>{d.name}</h4><div>{d.figure && <p className="nu">{d.figure}</p>}<p>{d.found}</p></div><p><strong>First step:</strong> {d.first_step}</p><p className="evt" style={{ marginTop: "auto" }}><strong>{BASIS[d.basis].name}</strong> {BASIS[d.basis].what}</p></article>
              ))}</div></div>
          </details>
        ))}</div>
        <details className="xp" style={{ marginTop: 14 }}><summary>Where does this come from?</summary><p>The five skills are always here. When our signals stress one, we say so. The links to themes are our reading, not a measurement. Human skills are also called soft skills.</p></details>
        <p className="sm mu" style={{ marginTop: 20 }}>Sources: {sources.map(([url, name], n) => <span key={url}>{n > 0 && (n === sources.length - 1 ? " and " : ", ")}<Out to={url}>{name.replace(/^(Trial|Summary|Test)\b/, (w) => w.toLowerCase())}</Out></span>)}. Surveys show what employers say, not what they do.</p>
      </section>

      <Clouds from="#10161F" up left={-900} />
      <section className="dk sec"><Sky of="skills" part={1} /><div className="w">
        <h2>AI and people</h2><p className="in">What AI does well, and what people decide</p>
        <div className="ap">
          <div className="af"><div><svg viewBox="10 26 244 250" aria-hidden="true"><g fill="#8FA2E6" dangerouslySetInnerHTML={{ __html: MACHINE }} /></svg></div><b>AI does well</b></div>
          <ul>{rows.map((r) => <li key={r.id}><p className="al"><span className="read">AI does well: </span>{r.ai_does}</p><h3>{r.area}</h3><p className="pl"><span className="read">People decide: </span>{r.people_decide}</p></li>)}</ul>
          <div className="af pf"><div><svg viewBox="-14 0 250 336" aria-hidden="true"><g transform="matrix(-1 0 0 1 216 0)"><g className="pt" fill="#FFD98A" dangerouslySetInnerHTML={{ __html: PERSON }} /></g></svg></div><b>People decide</b></div>
        </div>
        <p style={{ marginTop: 26, fontSize: 19 }}>People can miss AI’s mistakes too, so check with care.</p>
        <details className="xp" style={{ marginTop: 6 }}><summary>Where does this come from?</summary><p>This shows what people should keep, not that people are better. In several tests AI scored higher. Working together is not always better either: across <Out to="https://pmc.ncbi.nlm.nih.gov/articles/PMC11659167/">106 experiments</Out> from 2020 to 2023, people with AI did worse on average than the better of the two alone.</p>
          <div className="srg">{rows.map((r) => <p key={r.id}><strong>{r.area}.</strong> {linked(r.disagreement, r.sources).map((p, n) => (p.url ? <Out key={n} to={p.url}>{p.words}</Out> : p.words))}</p>)}</div></details>
      </div></section>
      <Clouds from="#10161F" left={-700} />

      <section className="w sec">
        <h2>Technical skills</h2><p className="in">For a specific job or tool</p>
        {technical.length ? <div className="kg">{technical.map((s, n) => {
          const name = <h3>{s.name}</h3>, on = <div style={{ display: "grid", gap: 6 }}><Themes ids={s.themes} themes={themes} tones={ON_DARK} /></div>;
          const found = <div>{s.figure && <p className="nu">{s.figure}</p>}<p style={{ marginTop: 8 }}>{s.found}</p></div>;
          const first = <div className="fs"><strong>First step</strong><p>{s.first_step}</p></div>, tag = <div className="tag"><strong>Evidence: {STRENGTH[s.strength].name}</strong><span>{STRENGTH[s.strength].what}</span></div>;
          return n ? <article key={s.id} className={`kd a${n > rest - pairs ? " w3" : ""}`} id={`a${n}`}>{name}{on}{found}{first}{tag}</article>
            : <article key={s.id} className="kd a f" id="a0"><div style={{ display: "grid", gap: 16 }}>{name}{on}</div>{found}<div style={{ display: "grid", gap: 16 }}>{first}{tag}</div></article>;
        })}</div> : <p style={{ marginTop: 36 }}>No technical skill has enough evidence this month.</p>}
      </section>

      {certifications.length > 0 && <section className="w" style={{ paddingBottom: 110 }}>
        <h2>Certifications</h2><p className="in">Exams and courses worth taking now</p>
        <details className="xp"><summary>How did we choose these?</summary><p>Each one matches a theme with current signals. As far as we could check{checked ? ` on ${fullDate(checked)}` : ""}, anyone can take these.</p></details>
        <div className="ce">{open.map((c) => <article key={c.id}><Themes ids={[c.theme_id]} themes={themes} tones={ON_WHITE} /><h3>{c.name}</h3><p><strong>{c.provider}.</strong> {c.for_whom}</p><p className="mu sm">Why now: {c.why_now}</p><Status c={c} today={today} />{c.url && <Out to={c.url} as="ln sm">See the certification</Out>}</article>)}</div>
        {limited.length > 0 && <div className="rs"><div><h3>Only for some people</h3><p>You need to meet a condition before you can take these.</p></div>{limited.map((c) => <div key={c.id}><h3>{c.name}</h3><p>{c.name.startsWith("Claude") ? "" : `${c.provider}. `}{c.what_to_know}</p><Status c={c} today={today} />{c.url && <Out to={c.url} as="ln sm">{c.name.endsWith("s") ? "See who can take them" : "See what you need"}</Out>}</div>)}</div>}
      </section>}
    </Page>
  );
}

/** The first signal in full, then how many others say the same. */
const Stressed = ({ by }: { by: SkillPage["human"][number]["stressed"] }) => {
  const names = [...new Map(by.map((s) => [s.signal, s])).values()], [first, ...others] = names;
  return <><b>Stressed by this month’s signals:</b> {first!.signal}. {first!.fact.replace(/[.]$/, "")}.{others.length > 0 && <details className="mo4"><summary>And {others.length} more</summary><ul>{others.map((s) => <li key={s.signal}>{s.signal}</li>)}</ul></details>}</>;
};

const Themes = ({ ids, themes, tones }: { ids: string[]; themes: SkillPage["themes"]; tones: Record<string, string> }) => <>{ids.map((id) => { const t = themes.find((x) => x.id === id); return t && <p key={id} className="kt"><i style={{ background: tones[t.area_id] }} /><span>{t.name}</span></p>; })}</>;
/** Said only when there is something to watch for: an exam that is ending, or a check that is old or missing. */
const Status = ({ c, today }: { c: Certification; today: string }) => {
  const says = [c.status === "retiring" && "Being retired.", !c.last_checked ? "We have not checked this one yet." : checkDue(c.last_checked, today) && `Last checked ${fullDate(c.last_checked)}.`].filter(Boolean).join(" ");
  return says ? <p className="mu sm">{says}</p> : null;
};
