"use client";
// "Try your own": the same seven parts, for the visitor's own idea. No AI is used, and nothing leaves the browser.
import { useRef, useState, type ReactNode } from "react";
import { affectedLine, ANGLE_WORDS, CHOICES, DROPS, filled, FITS, HINTS, isLate, keptOwn, someoneDidIt, summary, worstLine, written, type Angle, type Choice, type Own } from "../lib/ideas.ts";
import { KindMark } from "./ideas.tsx";

export const PARTS = ["Question", "Place", "Four ways", "Drop", "Shape", "Weigh", "Proof"];
type Text = Exclude<keyof Own, "drops" | "pick">;

const Hint = ({ children }: { children: string }) => <details className="hint"><summary>Not sure?</summary><p>{children}</p></details>;
const Field = ({ title, children }: { title: string; children: ReactNode }) => <div className="field"><p className="field-name">{title}</p>{children}</div>;

export function OwnIdea({ part, setPart, own, setOwn, choices, themes }: { part: number; setPart: (n: number) => void; own: Own; setOwn: (own: Own) => void; choices: Choice[]; themes: string[] }) {
  const [find, setFind] = useState("");
  const [theme, setTheme] = useState("");
  const [copied, setCopied] = useState<"" | "yes" | "no">("");
  const result = useRef<HTMLTextAreaElement>(null);
  const change = (more: Own) => { setOwn({ ...own, ...more }); setCopied(""); };

  const pills = (label: string, options: readonly string[], chosen: string | undefined, choose: (words: string) => void, fits: readonly string[] = []) => (
    <div className="choices" role="group" aria-label={label}>{options.map((option) => {
      const words = filled(option, own);
      return <button key={option} type="button" aria-pressed={chosen === words} onClick={() => choose(chosen === words ? "" : words)}>{words}{fits.includes(option) && <> <small>Good fit</small></>}</button>;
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
      <div className="parts" role="group" aria-label="Parts of your idea">{PARTS.map((name, n) => <button key={name} type="button" aria-pressed={part === n} onClick={() => setPart(n)}>{n + 1}. {name}</button>)}</div>
      <div className="own">
        <div>
          {part === 0 && <>
            <Field title="Which signal do you want to talk about?">
              <div className="pair">
                <input aria-label="Search the signals" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search the signals" />
                <select aria-label="Show one theme" value={theme} onChange={(e) => setTheme(e.target.value)}><option value="">All themes</option>{themes.map((t) => <option key={t}>{t}</option>)}</select>
              </div>
              <div className="signal-list" role="group" aria-label="Signals you can choose" tabIndex={0}>
                {themes.map((t) => ({ t, list: found.filter((c) => c.theme === t) })).filter(({ list }) => list.length).map(({ t, list }) => (
                  <div key={t}><h3>{t}</h3>{list.map((c) => (
                    <button key={c.id} type="button" aria-pressed={own.signal === c.name} onClick={() => change({ signal: own.signal === c.name ? "" : c.name })}><KindMark kind={c.kind} /><span>{c.name}<small>{c.fact}</small></span><b>{c.level}</b></button>
                  ))}</div>
                ))}
                {!found.length && <p>No signal matches. Try another word, or write your own headline below.</p>}
              </div>
              <p className="kinds"><span>Round: opportunity.</span><span>Diamond: risk.</span><span>Square: rule.</span></p>
              <p className="sub-name">Your choice, or your own headline</p>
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
              <p className="sub-name">1. Who feels it most?</p>{pills("Who", CHOICES.who, own.who, (who) => change({ who, affected: affectedLine(who, own.help) }))}
              <p className="sub-name">2. What would help them?</p>{pills("Help", CHOICES.help, own.help, (help) => change({ help, affected: affectedLine(own.who, help) }))}
              {box("affected", ANGLE_WORDS.affected.name, "Your idea, in one line")}<Hint>{HINTS.affected}</Hint>
            </Field>
            <Field title={ANGLE_WORDS.best_worst.name}>
              <p className="sub-name">1. What could go wrong?</p>{pills("What could go wrong", CHOICES.wrong, own.wrong, (wrong) => change({ wrong, best_worst: worstLine(wrong, own.around) }))}
              <p className="sub-name">2. What is the way round it?</p>{pills("The way round", CHOICES.around, own.around, (around) => change({ around, best_worst: worstLine(own.wrong, around) }))}
              {box("best_worst", ANGLE_WORDS.best_worst.name, "Your idea, in one line")}<Hint>{HINTS.best_worst}</Hint>
            </Field>
            <Field title={ANGLE_WORDS.closer.name}>{pick("closer", "Ideas for your place")}{box("closer", ANGLE_WORDS.closer.name)}<Hint>{filled(HINTS.closer, own)}</Hint></Field>
            <Field title={ANGLE_WORDS.lasts.name}>{pick("lasts", "What lasts")}{box("lasts", ANGLE_WORDS.lasts.name)}<Hint>{HINTS.lasts}</Hint></Field>
          </>}
          {part === 3 && <Field title="Keep or drop each idea">
            {!mine.length && <p>You have no ideas yet. Go back to “Four ways” and choose at least one.</p>}
            {mine.map((a) => (
              <label key={a} className="verdict">{own[a]}
                <select value={own.drops?.[a] ?? ""} onChange={(e) => change({ drops: { ...own.drops, [a]: e.target.value } })}><option value="">Keep it</option>{DROPS.map((why) => <option key={why} value={why}>{why.startsWith("merged") ? "Merge it with another idea" : `Drop it: ${why}`}</option>)}</select>
              </label>
            ))}
            <Hint>{HINTS.drop}</Hint>
          </Field>}
          {part === 4 && <>
            <Field title="Which idea will you take forward?">
              {!kept.length && <p>Keep at least one idea first. Go back to “Four ways” or “Drop”.</p>}
              <div className="choices" role="group" aria-label="Ideas you kept">{kept.map((a: Angle) => <button key={a} type="button" aria-pressed={own.pick === a} onClick={() => change({ pick: own.pick === a ? undefined : a })}>{own[a]}</button>)}</div>
              <Hint>{HINTS.pick}</Hint>
            </Field>
            <Field title="What will it do?">{pick("does", "What it does")}<Hint>{HINTS.does}</Hint></Field>
            <Field title="What form will it take?">{pick("form", "Form", FITS[own.does ?? ""])}<Hint>{HINTS.form}</Hint></Field>
          </>}
          {part === 5 && <>
            <Field title="How much work is a first version?">{pick("effort", "Work")}<Hint>{HINTS.effort}</Hint></Field>
            <Field title="How soon does it matter?">{pick("timing", "Timing")}<div role="status">{isLate(own) && <p className="late"><strong>This one may arrive too late.</strong> The news will move on before you finish. Make it smaller, or choose another idea.</p>}</div><Hint>{HINTS.timing}</Hint></Field>
          </>}
          {part === 6 && <>
            <Field title="Has anyone done it, and measured the result?">{pick("proof", "Proof")}{someoneDidIt(own) && box("whoDid", "Who did it", "Who, what changed, and the link, if you have it")}<Hint>{HINTS.proof}</Hint></Field>
            <Field title="What is the smallest test you could run?">{pick("test", "Tests")}{box("test", "Your first test")}<Hint>{HINTS.test}</Hint></Field>
          </>}
        </div>
        <div className="so-far">
          <h3>Your idea so far</h3>
          <p>Copy it before you leave. This page forgets it.</p>
          <textarea ref={result} readOnly aria-label="Your idea so far" value={text || "Your answers appear here as you choose."} />
          <button type="button" className="main-button" onClick={copy}>{told || "Copy my idea"}</button>
          <span role="status" className="sr">{told}</span>
        </div>
      </div>
    </>
  );
}
