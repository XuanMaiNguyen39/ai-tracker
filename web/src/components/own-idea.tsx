"use client";
// "Try your own": the same walk, for the visitor's own ideas and the ones they kept. No AI is used, and nothing leaves the browser.
import { useRef, useState, type ReactNode } from "react";
import { affectedLine, ANGLE_WORDS, CHOICES, EFFORT, entries, filled, FITS, HINTS, keepOwn, keptOwn, lower, nowOn, ONE_BY_ONE, rate, summary, timeBox, TIMING, withPlace, worstLine, type Choice, type IdeaOption, type Own, type OwnEntry, type Rated } from "../lib/ideas.ts";
import { Keep, on } from "./ideas.tsx";

export const PARTS = ["Question", "Place", "Four ways", "Choose", "Shape", "Time", "Proof"];
type Text = Exclude<keyof Own, "extra" | "rated" | "first" | "now">;
type Answer = Exclude<keyof Rated, "keep">;

const KINDS = ["opportunity", "risk", "rule"];
const LONGEST = 200;
const Hint = ({ children }: { children: string }) => <details className="ns"><summary>Not sure?</summary><p>{children}</p></details>;
const Field = ({ title, children }: { title: string; children: ReactNode }) => <div className="fg"><p className="lb">{title}</p>{children}</div>;
const Our = ({ children }: { children: string }) => <p className="inf">For information, our view: {children}. You decide.</p>;

type Props = { part: number; /** Opens a part, and one of the visitor's ideas in it. */ show: (part: number, now?: string) => void; toIdeas: () => void; own: Own; setOwn: (own: Own) => void; /** The ideas kept in the walkthrough. */ brought: IdeaOption[]; choices: Choice[]; themes: string[] };
export function OwnIdea({ part, show, toIdeas, own, setOwn, brought, choices, themes }: Props) {
  const [find, setFind] = useState("");
  const [theme, setTheme] = useState("");
  const [fresh, setFresh] = useState("");
  const [empty, setEmpty] = useState(false);
  const [copied, setCopied] = useState<"" | "yes" | "no">("");
  const result = useRef<HTMLTextAreaElement>(null), adding = useRef<HTMLInputElement>(null);
  const set = (next: Own) => { setOwn(next); setCopied(""); };
  const change = (more: Own) => set(withPlace(own, more));

  const pills = (label: string, options: readonly string[], chosen: string | undefined, choose: (words: string) => void, fits: readonly string[] = []) => (
    <div className="sg7" role="group" aria-label={label}>{options.map((option) => {
      const words = filled(option, own);
      return <Keep key={option} yes={chosen === words} press={() => choose(chosen === words ? "" : words)}><span>{words}{fits.includes(option) && <>{" "}<small>Good fit</small></>}</span></Keep>;
    })}</div>
  );
  const field = (label: string, value: string | undefined, write: (words: string) => void, hint = "Choose above, or write your own") => <input aria-label={`${label}: your answer`} value={value ?? ""} maxLength={LONGEST} autoComplete="off" onChange={(e) => write(e.target.value)} placeholder={hint} />;
  const pick = (key: Text & keyof typeof CHOICES, label: string) => pills(label, CHOICES[key], own[key], (words) => change({ [key]: words }));
  const box = (key: Text, label: string, hint?: string) => field(label, own[key], (words) => change({ [key]: words }), hint);

  const wanted = find.trim().toLowerCase();
  const found = choices.filter((c) => (!theme || c.theme === theme) && (!wanted || `${c.name} ${c.fact} ${c.theme}`.toLowerCase().includes(wanted)));
  const loses = own.kind === "Who loses if";
  const all = entries(own, brought), kept = keptOwn(own, brought), text = summary(own, brought);

  // Shape, Time and Proof are about one idea at a time.
  const idea = nowOn(own, kept), said: Rated = (idea && own.rated?.[idea.key]) ?? {}, time = timeBox(said);
  const answer = (key: Answer) => (words: string) => set(rate(own, idea!.key, { [key]: words }));
  const pickFor = (key: Answer & keyof typeof CHOICES, label: string, fits?: readonly string[]) => pills(label, CHOICES[key], said[key], answer(key), fits);
  const boxFor = (key: Answer, label: string, hint?: string) => field(label, said[key], answer(key), hint);

  const add = () => {
    const name = fresh.trim(), id = Math.max(0, ...(own.extra ?? []).map((e) => e.id)) + 1;
    setEmpty(!name);
    if (name) { set(keepOwn({ ...own, extra: [...(own.extra ?? []), { id, name }] }, `extra-${id}`, true)); setFresh(""); }
    adding.current?.focus();
  };
  const remove = (e: OwnEntry) => { const { [e.key]: gone, ...rated } = own.rated ?? {}; set({ ...keepOwn(own, e.key, false), extra: own.extra?.filter((x) => x.id !== e.extra), rated }); adding.current?.focus(); };
  const cards = (list: OwnEntry[]) => <div className="crd">{list.map((e) => {
    const yes = Boolean(own.rated?.[e.key]?.keep);
    return <div key={e.key} className={`opt${yes ? " kp" : ""}`}><Keep yes={yes} press={() => set(keepOwn(own, e.key, !yes))}><span><strong>{e.name}</strong> <span>{e.note}</span></span></Keep>{e.extra && <button type="button" className="rmv" aria-label={`Remove this idea: ${e.name}`} onClick={() => remove(e)}>Remove this idea</button>}</div>;
  })}</div>;

  const told = copied === "yes" ? "Copied" : copied === "no" ? "Select the text and copy it" : "";
  const copy = async () => {
    if (!text) return;
    try { await navigator.clipboard.writeText(text); setCopied("yes"); }
    catch { result.current?.focus(); result.current?.select(); setCopied("no"); }
  };

  return (
    <>
      <div className="sub" role="group" aria-label="Parts">{PARTS.map((name, n) => <button key={name} type="button" {...on(part === n)} onClick={() => show(n)}>{n + 1}. {name}</button>)}</div>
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
            <Field title="Which question will you ask?">{pills("Question", CHOICES.kind, own.kind, (kind) => change({ kind, ask: "" }))}<Hint>{HINTS.kind}</Hint></Field>
            <Field title={`${loses ? "Who loses if" : "What if"}… Finish the sentence`}>{pills("Ways to finish the sentence", CHOICES[loses ? "ask1" : "ask0"], own.ask, (ask) => change({ ask }))}{box("ask", "Finish the sentence")}<Hint>{HINTS[loses ? "ask1" : "ask0"]}</Hint></Field>
          </>}
          {part === 1 && <>
            <Field title="Your place">{pick("place", "Places")}{box("place", "Your place")}<Hint>{HINTS.place}</Hint></Field>
            <Field title="Your industry">{pick("industry", "Industries")}{box("industry", "Your industry")}<Hint>{HINTS.industry}</Hint></Field>
          </>}
          {part === 2 && <>
            <p className="mu">Each way can give you one idea. Fill in as many as you like.</p>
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
          {part === 3 && <>
            <p className="mu">Tick the ideas to keep. The rest drop away.</p>
            <Field title="Ideas you wrote">
              {all.some((e) => !e.ours) ? cards(all.filter((e) => !e.ours)) : <p>None yet. <button type="button" className="lnk" onClick={() => show(2)}>Go to “Four ways”</button>, or write one here.</p>}
              <form className="adr" onSubmit={(e) => { e.preventDefault(); add(); }}><input ref={adding} aria-label="Write another idea" placeholder="Write another idea" maxLength={LONGEST} autoComplete="off" value={fresh} onChange={(e) => { setFresh(e.target.value); setEmpty(false); }} /><button className="b2">Add</button></form>
              <p className="ers" role="alert">{empty && "Write your idea first."}</p>
            </Field>
            <Field title="Ideas you kept in the walkthrough">
              {brought.length ? cards(all.filter((e) => e.ours)) : <p>None yet. <button type="button" className="lnk" onClick={toIdeas}>Choose some there</button> if you want to bring them here.</p>}
              <Hint>{HINTS.choose}</Hint>
            </Field>
          </>}
          {part >= ONE_BY_ONE && !idea && <p>You have not kept any ideas yet. <button type="button" className="lnk" onClick={() => show(3)}>Go to “Choose”</button> and tick at least one.</p>}
          {part >= ONE_BY_ONE && idea && <div>
            {kept.length > 1 && <div className="tbs" role="group" aria-label="Your ideas">{kept.map((e) => <button key={e.key} type="button" {...on(e === idea)} onClick={() => show(part, e.key)}>{e.name}</button>)}</div>}
            <h3 className="nme">{idea.name}</h3>
          </div>}
          {part === 4 && idea && <>
            <Field title="What will it do?">{pickFor("does", "What it does")}{boxFor("does", "What it will do")}<Hint>{HINTS.does}</Hint></Field>
            <Field title="What form will it take?">{pickFor("form", "Form", FITS[said.does ?? ""])}{boxFor("form", "The form")}<Hint>{HINTS.form}</Hint></Field>
          </>}
          {part === 5 && idea && <>
            <Field title="How much work is a first version?">{pickFor("effort", "Work")}<Hint>{HINTS.effort}</Hint></Field>
            <Field title="How soon does it matter?">{pickFor("timing", "Timing")}<Hint>{HINTS.timing}</Hint><div role="status">{time && <div className="bx7"><h4>{time.name}</h4><p>{time.says}</p></div>}</div></Field>
            <Field title="Why do you think so?">{boxFor("why_time", "Why you chose this time", "Write your reason, if you like")}</Field>
            {idea.ours && <Our>{`${lower(EFFORT[idea.ours.effort].name)}, ${lower(TIMING[idea.ours.timing].name)}`}</Our>}
          </>}
          {part === 6 && idea && <>
            <Field title="How much value would it bring?">{pickFor("value", "Value")}{boxFor("why_value", "Who gains, and how", "Who gains, and how? In your own words")}<Hint>{HINTS.value}</Hint></Field>
            <Field title="Has anyone done it, and measured the result?">{pickFor("proof", "Proof")}{boxFor("link", "Who did it, or a link", "Who did it, or a link, if you have one")}<Hint>{HINTS.proof}</Hint></Field>
            <Field title="What is the smallest test you could run?">{pickFor("test", "Tests")}{boxFor("test", "Your first test")}<Hint>{HINTS.test}</Hint></Field>
            <div className="sg7"><Keep yes={own.first === idea.key} press={() => set({ ...own, first: own.first === idea.key ? undefined : idea.key })}>Start with this idea</Keep></div>
            {idea.ours && <Our>{idea.ours.points ? `value score ${idea.ours.points} out of 100` : "we have no value score for it"}</Our>}
          </>}
        </div></div>
        <div className="you">
          <h3>Your ideas so far</h3>
          <p className="sm mu" style={{ color: "#4A5464" }}>Copy them before you leave. This page forgets them.</p>
          <textarea id="sum" ref={result} readOnly aria-label="Your ideas so far" value={text || "Your answers appear here as you choose."} />
          <button type="button" className="bt" style={{ width: "100%", marginTop: 14 }} onClick={copy}>{told || "Copy my ideas"}</button>
          <span role="status" className="read">{told}</span>
        </div>
      </div>
    </>
  );
}
