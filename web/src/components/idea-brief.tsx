// The brief of one idea: what it is worth, who has seen results, what that does not prove, and where to start. It shows only what was researched.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { briefText, type IdeaOption } from "../lib/ideas.ts";

/** Opens beside this page, because leaving it forgets the visitor's choices. */
const Out = ({ to, children }: { to: string; children: ReactNode }) => <a href={to} target="_blank" rel="noreferrer">{children}</a>;

export function IdeaBrief({ idea, signal, header, close }: { idea: IdeaOption; signal: string; header: ReactNode; close: () => void }) {
  const title = useRef<HTMLHeadingElement>(null), b = idea.brief;
  const [copied, setCopied] = useState("Copy this brief");
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  const copy = () => navigator.clipboard.writeText(briefText({ ...idea, brief: b! })).then(() => setCopied("Copied"), () => setCopied("Copy was blocked"));
  const pairs = (rows: { name: string; what: string; link?: string }[]) => <ul>{rows.map((r) => <li key={r.name}><strong>{r.link ? <Out to={r.link}>{r.name}</Out> : r.name}</strong>{r.what}</li>)}</ul>;
  return (
    <>
      <section className="op1 bn dk end bhd">
        {header}
        <div className="w">
          <button type="button" className="clr" onClick={close}>Back to your ideas</button>
          <h1 ref={title} tabIndex={-1}>{idea.name}</h1><p className="says">{idea.says}</p>
          {b && <div className="ptc"><div><h2>Business value</h2><p className="pit">{b.pitch}</p></div><div className="fgs">{b.figures.map((f) => <p key={f.figure}><b>{f.figure}</b> {f.meaning}</p>)}</div></div>}
          <p className="mu sm">From the signal: {signal}</p>
        </div>
      </section>
      <div className="w bsc">{b ? <>
        <section className="sec"><h2>Who has seen results</h2><p className="mu sm">“Told by the seller” means the firm that sells the tool published the story.</p>
          <div className="res">{b.results.map((r) => <article key={r.who}><h3>{r.who}</h3><p>{r.what}</p><p className="mu sm">{r.told_by}. <Out to={r.link}>Read it<span className="read">: {r.who}</span></Out></p></article>)}</div>
          <p className="ntp"><strong>What this does not prove.</strong> {b.not_proven}{b.not_proven_link && <> <Out to={b.not_proven_link}>Source</Out></>}</p></section>
        <section className="sec"><h2>How to make it worth it</h2><ol>{b.how.map((h) => <li key={h}>{h}</li>)}</ol></section>
        <section className="drs">
          <div><h2>Areas to look into</h2>{pairs(b.areas)}</div>
          <div><h2>Tools to look into</h2>{pairs(b.tools)}</div>
          <div><h2>Words to search</h2><div className="kws">{b.search_words.map((k) => <Out key={k} to={`https://www.google.com/search?q=${encodeURIComponent(k)}`}>{k}</Out>)}</div><p className="mu sm">Press one to search for it.</p></div>
        </section>
        <section className="sth"><h2>Start here</h2><p>{b.start_here}</p><button type="button" className="bt" aria-live="polite" onClick={copy}>{copied}</button></section>
        <section className="tlk"><h2>Talk about it</h2>{b.discuss.map((q) => <p key={q}>{q}</p>)}</section>
      </> : <p className="nry">This brief is not researched yet.</p>}</div>
    </>
  );
}
