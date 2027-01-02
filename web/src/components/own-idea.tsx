"use client";
// "Try your own": the same seven parts, for the visitor's own idea. No AI is used, and nothing leaves the browser.
import { useRef, useState, type ReactNode } from "react";
import { affectedLine, ANGLE_WORDS, CHOICES, DROPS, filled, FITS, HINTS, isLate, keptOwn, someoneDidIt, summary, withPlace, worstLine, written, type Angle, type Choice, type Own } from "../lib/ideas.ts";
import { on } from "./ideas.tsx";

export const PARTS = ["Question", "Place", "Four ways", "Drop", "Shape", "Weigh", "Proof"];
type Text = Exclude<keyof Own, "drops" | "pick">;

const KINDS = ["opportunity", "risk", "rule"];
const Hint = ({ children }: { children: string }) => <details className="ns"><summary>Not sure?</summary><p>{children}</p></details>;
const Field = ({ title, children }: { title: string; children: ReactNode }) => <div className="fg"><p className="lb">{title}</p>{children}</div>;

export function OwnIdea({ part, setPart, own, setOwn, choices, themes }: { part: number; setPart: (n: number) => void; own: Own; setOwn: (own: Own) => void; choices: Choice[]; themes: string[] }) {
  const [find, setFind] = useState("");
  const [theme, setTheme] = useState("");
  const [copied, setCopied] = useState<"" | "yes" | "no">("");
  const result = useRef<HTMLTextAreaElement>(null);
  const change = (more: Own) => { setOwn(withPlace(own, more)); setCopied(""); };

  const pills = (label: string, options: readonly string[], chosen: string | undefined, choose: (words: string) => void, fits: readonly string[] = []) => (
    <div className="sg7" role="group" aria-label={label}>{options.map((option) => {
      const words = filled(option, own);
      return <button key={option} type="button" {...on(chosen === words)} onClick={() => choose(chosen === words ? "" : words)}>{words}{fits.includes(option) && " "}{fits.includes(option) && <small>Good fit</small>}</button>;
    })}</div>
  );
  const pick = (key: Text & keyof typeof CHOICES, label: string, fits?: readonly string[]) => pills(label, CHOICES[key], own[key], (words) => change({ [key]: words }), fits);
  const box = (key: Text, label: string, hint = "Choose above, or write your own") => <input aria-label={`${label}: your answer`} value={own[key] ?? ""} onChange={(e) => change({ [key]: e.target.value })} placeholder={hint} />;

  const wanted = find.trim().toLowerCase();
  const found = choices.filter((c) => (!theme || c.theme === theme) && (!wanted || `${c.name} ${c.fact} ${c.theme}`.toLowerCase().includes(wanted)));
  const loses = own.kind === "Who loses if";
  const mine = written(own), kept = keptOwn(own), text = summary(own);

  const told = copied === "yes" ? "Copied" : copied === "no" ? "Select the text and copy it" : "";

  const copy = async () => {
    if (!text) return;
    try { await navigator.clipboard.writeText(text); setCopied("yes"); }
    catch { result.current?.focus(); result.current?.select(); setCopied("no"); }
  };

  return (
    <>
      <div className="sub" role="group" aria-label="Parts of your idea">{PARTS.map((name, n) => <button key={name} type="button" {...on(part === n)} onClick={() => setPart(n)}>{n + 1}. {name}</button>)}</div>
      <div className="r7">
        <div><div className="fl">
          {part === 0 && <>
            <Field title="Which signal do you want to talk about?">
              <div className="f22">
                <input aria-label="Search the signals" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search the signals" />
                <select aria-label="Show one theme" value={theme} onChange={(e) => setTheme(e.target.value)}><option value="">All themes</option>{themes.map((t) => <option key={t}>{t}</option>)}</select>
              </div>
              <div className="sgl" role="group" aria-label="Signals you can choose" tabIndex={0}>
                {themes.map((t) => ({ t, list: found.filter((c) => c.theme === t) })).filter(({ list }) => list.length).map(({ t, list }) => (
                  <div key={t}><h4 aria-level={3}>{t}</h4>{list.map((c) => (
                    <button key={c.id} type="button" {...on(own.signal === c.name)} onClick={() => change({ signal: own.signal === c.name ? "" : c.name })}><i className={`kx k${KINDS.indexOf(c.kind ?? "opportunity")}`} /><span>{c.name}<small>{c.fact}</small></span><b>{c.level}</b></button>
                  ))}</div>
                ))}
                {!found.length && <p style={{ padding: 18 }}>No signal matches. Try another word, or write your own headline below.</p>}
              </div>
              <p className="kk7"><span>Round: opportunity.</span><span>Diamond: risk.</span><span>Square: rule.</span></p>
              <p className="sst" style={{ marginTop: 14 }}>Your choice, or your own headline</p>
              {box("signal", "Signal or headline", "Choose above, or write a headline you saw")}
              <Hint>{HINTS.signal}</Hint>
            </Field>
            <Field title="Which question will you ask?">{pick("kind", "Question")}<Hint>{HINTS.kind}</Hint></Field>
            <Field title={`${loses ? "Who loses if" : "What if"}… Finish the sentence`}>{pills("Ways to finish the sentence", CHOICES[loses ? "ask1" : "ask0"], own.ask, (ask) => change({ ask }))}{box("ask", "Finish the sentence")}<Hint>{HINTS[loses ? "ask1" : "ask0"]}</Hint></Field>
          </>}
          {part === 1 && <>
            <Field title="Your place">{pick("place", "Places")}{box("place", "Your place")}<Hint>{HINTS.place}</Hint></Field>
            <Field title="Your industry">{pick("industry", "Industries")}{box("industry", "Your industry")}<Hint>{HINTS.industry}</Hint></Field>
          </>}
          {part === 2 && <>
            <Field title={ANGLE_WORDS.affected.name}>
              <p className="sst">1. Who feels it most?</p>{pills("Who", CHOICES.who, own.who, (who) => change({ who, affected: affectedLine(who, own.help) }))}
              <p className="sst">2. What would help them?</p>{pills("Help", CHOICES.help, own.help, (help) => change({ help, affected: affectedLine(own.who, help) }))}
              {box("affected", ANGLE_WORDS.affected.name, "Your idea, in one line")}<Hint>{HINTS.affected}</Hint>
            </Field>
            <Field title={ANGLE_WORDS.best_worst.name}>
              <p className="sst">1. What could go wrong?</p>{pills("What could go wrong", CHOICES.wrong, own.wrong, (wrong) => change({ wrong, best_worst: worstLine(wrong, own.around) }))}
              <p className="sst">2. What is the way round it?</p>{pills("The way round", CHOICES.around, own.around, (around) => change({ around, best_worst: worstLine(own.wrong, around) }))}
              {box("best_worst", ANGLE_WORDS.best_worst.name, "Your idea, in one line")}<Hint>{HINTS.best_worst}</Hint>
            </Field>
            <Field title={ANGLE_WORDS.closer.name}>{pick("closer", "Ideas for your place")}{box("closer", ANGLE_WORDS.closer.name)}<Hint>{filled(HINTS.closer, own)}</Hint></Field>
            <Field title={ANGLE_WORDS.lasts.name}>{pick("lasts", "What lasts")}{box("lasts", ANGLE_WORDS.lasts.name)}<Hint>{HINTS.lasts}</Hint></Field>
          </>}
          {part === 3 && <Field title="Keep or drop each idea">
            {!mine.length && <p>You have no ideas yet. Go back to “Four ways” and choose at least one.</p>}
            {mine.map((a) => (
              <div key={a} style={{ marginBottom: 14 }}><label htmlFor={`d-${a}`}>{own[a]}</label>
                <select id={`d-${a}`} value={own.drops?.[a] ?? ""} onChange={(e) => change({ drops: { ...own.drops, [a]: e.target.value } })}><option value="">Keep it</option>{DROPS.map((why) => <option key={why} value={why}>{why.startsWith("merged") ? "Merge it with another idea" : `Drop it: ${why}`}</option>)}</select></div>
            ))}
            <Hint>{HINTS.drop}</Hint>
          </Field>}
          {part === 4 && <>
            <Field title="Which idea will you take forward?">
              {!kept.length && <p style={{ marginBottom: 10 }}>Keep at least one idea first. Go back to “Four ways” or “Drop”.</p>}
              <div className="sg7" role="group" aria-label="Ideas you kept">{kept.map((a: Angle) => <button key={a} type="button" {...on(own.pick === a)} onClick={() => change({ pick: own.pick === a ? undefined : a })}>{own[a]}</button>)}</div>
              <Hint>{HINTS.pick}</Hint>
            </Field>
            <Field title="What will it do?">{pick("does", "What it does")}<Hint>{HINTS.does}</Hint></Field>
            <Field title="What form will it take?">{pick("form", "Form", FITS[own.does ?? ""])}<Hint>{HINTS.form}</Hint></Field>
          </>}
          {part === 5 && <>
            <Field title="How much work is a first version?">{pick("effort", "Work")}<Hint>{HINTS.effort}</Hint></Field>
            <Field title="How soon does it matter?">{pick("timing", "Timing")}<div role="status">{isLate(own) && <p className="wrn" style={{ borderLeft: "4px solid #EE9560", paddingLeft: 14 }}><strong>This one may arrive too late.</strong> The news will move on before you finish. Make it smaller, or choose another idea.</p>}</div><Hint>{HINTS.timing}</Hint></Field>
          </>}
          {part === 6 && <>
            <Field title="Has anyone done it, and measured the result?">{pick("proof", "Proof")}{someoneDidIt(own) && <div className="prf">{box("whoDid", "Who did it", "Who did it, if you know")}{box("changed", "What changed", "What changed, if you know")}{box("link", "Link", "A link to it, if you have one")}</div>}<Hint>{HINTS.proof}</Hint></Field>
            <Field title="What is the smallest test you could run?">{pick("test", "Tests")}{box("test", "Your first test")}<Hint>{HINTS.test}</Hint></Field>
          </>}
        </div></div>
        <div className="you">
          <h3>Your idea so far</h3>
          <p className="sm mu" style={{ color: "#4A5464" }}>Copy it before you leave. This page forgets it.</p>
          <textarea id="sum" ref={result} readOnly aria-label="Your idea so far" value={text || "Your answers appear here as you choose."} />
          <button type="button" className="bt" style={{ width: "100%", marginTop: 14 }} onClick={copy}>{told || "Copy my idea"}</button>
          <span role="status" className="read">{told}</span>
        </div>
      </div>
    </>
  );
}
