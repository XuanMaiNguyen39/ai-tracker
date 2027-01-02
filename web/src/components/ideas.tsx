"use client";
// The Ideas page: the opening, the seven steps, and the way forward for the idea a visitor chooses.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ANGLE_WORDS, ANGLES, DOES, EFFORT, TIMING, lower, type BestIdea, type Choice, type Compared, type Does, type Effort, type IdeaSignal, type Own, type PathIdea, type Timing } from "../lib/ideas.ts";
import type { Kind } from "../lib/rating.ts";
import { count, fullDate, list } from "../lib/words.ts";
import { FirstMoment, calm, useOpening } from "./motion.tsx";
import { OwnIdea, PARTS } from "./own-idea.tsx";

type Props = { sample: boolean; signals: IdeaSignal[]; best: BestIdea[]; compared: Compared; choices: Choice[]; themes: string[]; header: ReactNode; sky: ReactNode; clouds: ReactNode; /** The tangled lines of news. */ tangle: ReactNode; /** From the address, so each step can be linked to. */ step: number };
export const STEPS = [["Signal", "Start with a signal", "Pick a change worth asking about"], ["Four ways", "Look four ways", "One change can lead to many ideas"], ["Drop", "Drop the weak ones", "Leave out ideas that will not hold up"], ["Shape", "Shape it", "Decide what it does and its form"],
  ["Weigh", "Weigh it", "How much work, and how soon it matters"], ["Best guess", "Our best guess", "Not the only answer, but where we’d start"], ["Your own", "Try your own", "Use the same steps on your own idea"]] as const;
const HINT = ["Click any signal to follow it.", "Click a way of looking, or switch to another signal.", "The green outline marks the idea you were just reading.", "", "", "Choose an idea to see it in full.", ""];
const KIND: Record<Kind, string> = { opportunity: "Opportunity", risk: "Risk", rule: "Rule" };
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** Gold is a filled circle, any other opportunity an open one; a rule is a square and a risk a diamond. */
const mark = (x: IdeaSignal) => (x.kind === "rule" ? "l2" : x.kind === "risk" ? "l3" : x.level === "Gold" ? "l1" : "l0");
/** A button that stays down while it is the chosen one. */
export const on = (yes: boolean) => ({ className: yes ? "on" : "", "aria-pressed": yes });
const More = ({ title, children }: { title: string; children: ReactNode }) => <details className="xp ov"><summary>{title}</summary><p>{children}</p></details>;
const Out = ({ to, children, as, style }: { to: string; children: ReactNode; as?: string; style?: CSSProperties }) => <a href={to} rel="noreferrer" className={as} style={style}>{children}</a>;

export function Ideas({ sample, signals, best, compared, choices, themes, header, sky, clouds, tangle, step: first }: Props) {
  const opening = useOpening("ideas-opening", [1500, 3900], first > 0);
  const [step, setStep] = useState(first);
  const [part, setPart] = useState(0);
  const [own, setOwn] = useState<Own>({});
  const topId = best[0]?.path_id;
  const [at, setAt] = useState(() => ({ signal: Math.max(0, signals.findIndex((s) => s.ideas.some((i) => i.id === topId))), angle: 0 }));
  const [chosen, setChosen] = useState<number | null>(null);
  const [drawn, setDrawn] = useState(true);
  const wait = useRef(0);
  const moved = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null), steps = useRef<HTMLDivElement>(null), way = useRef<HTMLDivElement>(null);

  const go = (n: number) => { opening.finish(); moved.current = true; setStep(n); if (n !== 6) setChosen(null); };
  useEffect(() => {
    if (!moved.current) return;
    if (step && steps.current && steps.current.getBoundingClientRect().top < 0) steps.current.scrollIntoView({ block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, [step, part]);
  /** Goes to the chosen idea first, then draws it, so its line is seen growing. */
  const choose = (id: number) => {
    clearTimeout(wait.current); setChosen(id); setDrawn(false);
    wait.current = window.setTimeout(() => {
      way.current?.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" });
      wait.current = window.setTimeout(() => { setDrawn(true); setTimeout(() => document.getElementById("ttl")?.focus({ preventScroll: true })); }, calm() ? 0 : 420);
    }, 40);
  };
  useEffect(() => () => clearTimeout(wait.current), []);

  const all = signals.flatMap((s) => s.ideas);
  const signalOf = (i: PathIdea) => signals.find((s) => s.id === i.item_id)!;
  const kept = all.filter((i) => i.outcome === "kept"), late = all.filter((i) => i.reason === "too_slow");
  const standing = [...kept, ...late].sort((a, b) => (b.example_points ?? 0) - (a.example_points ?? 0)); // step 3 comes before weighing, so ideas that were only too slow still stand
  const s = signals[at.signal]!, idea = s.ideas[at.angle]!;
  const picked = best.find((b) => b.path_id === chosen);
  const pathOf = (b: BestIdea) => all.find((i) => i.id === b.path_id)!;
  const shape = (i: PathIdea) => `${DOES[i.does!].name}, as a ${i.form}`;
  const work = (i: PathIdea) => `${EFFORT[i.effort!].name}, ${lower(TIMING[i.timing!].name)}`;
  const switcher = <div className="sw" role="group" aria-label="Signal">{signals.map((x, n) => <button key={x.id} type="button" {...on(n === at.signal)} onClick={() => setAt({ ...at, signal: n })}>{x.name}</button>)}</div>;
  const head = (n: number, more?: ReactNode) => <div className="sh"><h2 ref={heading} tabIndex={-1}>{STEPS[n - 1]![1]}</h2><p className="in">{STEPS[n - 1]![2]}</p>{more}</div>;
  const merged = all.filter((i) => i.outcome === "merged").length;
  const y = 44 + 100 * at.angle;

  const back = () => { if (step === 7 && part) { moved.current = true; setPart(part - 1); } else go(step - 1); };
  const next = () => { if (step === 7) { moved.current = true; setPart(part + 1); } else go(step + 1); };
  const nextName = step === 7 ? PARTS[part + 1] : STEPS[step]?.[1];

  return (
    <>
      <section className={`op1 bn dk wk ${opening.names}`} suppressHydrationWarning>
        {!first && <FirstMoment of="ideas-opening" />}
        {sky}
        {header}
        {step === 0 && (
          <div className="w g">
            <div>
              <h1 className="h1">Ideas</h1><p className="in">See how an idea is made, then make yours</p>
              <div className="sto"><p>A lot of news.<br />Find an idea in it.</p></div>
              <div className="sbt">
                <button type="button" className="bt" onClick={() => go(1)}>Start the walkthrough</button>
                <button type="button" className="b2" onClick={() => go(6)}>See our best guess</button>
                <button type="button" className="b2" onClick={() => go(7)}>Try your own</button>
              </div>
              <button type="button" className={opening.done ? "xb" : "skp"} style={{ marginTop: 18 }} onClick={opening.done ? opening.play : opening.finish}>{opening.done ? "Replay the opening" : "Skip the opening"}</button>
              <noscript><p>Each step also opens as its own page: {STEPS.map(([, name], n) => <a key={name} href={`/ideas?step=${n + 1}`}>{name} </a>)}</p></noscript>
            </div>
            <div className="fig">
              <div key={opening.runs}>
                <svg role="img" aria-label={`Many tangled lines of news meet at one point and leave as ${lower(count(signals.length))} signals`} viewBox="0 0 860 250" style={{ WebkitMaskImage: FADE, maskImage: FADE }}>
                  {tangle}
                  {signals.map((x, n) => <path key={x.id} className="ot" d={`M400 125C450 125 450 ${laneY(n, signals.length)} 520 ${laneY(n, signals.length)}H555`} fill="none" stroke="#F3F1E8" strokeWidth="3" opacity=".85" />)}
                  <g className="pt"><circle cx="400" cy="125" r="26" fill="none" stroke="#5CC09B" strokeOpacity=".5" /><circle cx="400" cy="125" r="13" fill="#5CC09B" /></g>
                </svg>
                {signals.map((x, n) => <button key={x.id} type="button" className="idn s4" style={{ top: `${Math.round(laneY(n, signals.length) / 2.5)}%` }} onClick={() => { setAt({ signal: n, angle: 0 }); go(1); }}>{x.name}</button>)}
              </div>
            </div>
          </div>
        )}
        <div className="w bd" id="steps" ref={steps}>
          {step > 0 && <>
            <h1 className="read">Ideas</h1>
            <div className="stp" role="group" aria-label="Steps"><i className="pl" style={{ width: `${((step - 1) / 7) * 100 + 1.4}%` }} />
              {STEPS.map(([short, name], n) => <button key={name} type="button" className={n + 1 === step ? "on" : n + 1 < step ? "dn" : ""} aria-current={n + 1 === step ? "step" : undefined} aria-label={`Step ${n + 1} ${short}: ${name}`} onClick={() => go(n + 1)}><b>{n + 1}</b>{" "}<span>{short}</span></button>)}
            </div>
            <div className="sb" key={step}>
              {step === 1 && <>{head(1)}<div className="r1">{signals.map((x, n) => (
                <button key={x.id} type="button" {...on(n === at.signal)} onClick={() => setAt({ signal: n, angle: 0 })}><span><h3>{x.name}</h3><span className="lvl"><i className={mark(x)} />{x.kind ? `${KIND[x.kind]}: ` : ""}{x.level}</span></span><span className="q">{x.question}</span></button>
              ))}</div></>}

              {step === 2 && <>{head(2)}{switcher}
                <div className="r2">
                  <svg viewBox="0 0 110 388" preserveAspectRatio="none" aria-hidden="true">{ANGLES.map((a, n) => <path key={a} d={`M0 194C60 194 40 ${44 + 100 * n} 110 ${44 + 100 * n}`} fill="none" stroke={n === at.angle ? "#5CC09B" : "#4A5464"} strokeWidth={n === at.angle ? 5 : 2} vectorEffect="non-scaling-stroke" />)}</svg>
                  <div className="an">{ANGLES.map((a, n) => <button key={a} type="button" {...on(n === at.angle)} onClick={() => setAt({ ...at, angle: n })}><strong>{ANGLE_WORDS[a].name}</strong><span>{ANGLE_WORDS[a].what}</span></button>)}</div>
                  <svg viewBox="0 0 70 388" preserveAspectRatio="none" aria-hidden="true"><path d={`M0 ${y}C40 ${y} 30 194 70 194`} fill="none" stroke="#5CC09B" strokeWidth="4" vectorEffect="non-scaling-stroke" /></svg>
                  <div className="pn" aria-live="polite"><p className="k">What we saw</p><p className="t">{idea.saw}</p>{idea.saw_link && <Out to={idea.saw_link} as="sm" style={{ display: "inline-flex", alignItems: "center", minHeight: 32 }}>Read the source</Out>}<hr /><p className="k">The idea it gave us</p><h3>{idea.name}</h3><p className="t">{idea.says}</p></div>
                </div>
              </>}

              {step === 3 && <>{head(3, <More title="Why drop an idea?">We leave out an idea if a free version exists, the evidence points against it, or it would be guesswork.{standing.some((i) => !i.free_checked_on) && (standing.every((i) => !i.free_checked_on) ? " We have not yet searched for free versions of the ideas we kept." : " Where no date is given, we have not yet searched for a free version.")}</More>)}
                <div className="cnt"><span><b>{all.length}</b>ideas from {lower(count(signals.length))} signals</span><span><b>{standing.length}</b>kept</span><span><b>{merged}</b>merged into another idea</span><span><b>{all.length - standing.length - merged}</b>dropped</span></div>
                <div className="r3">{signals.map((x) => (
                  <div key={x.id}><h3>{x.name}</h3>{x.ideas.map((i) => {
                    const stands = standing.includes(i);
                    return (
                      <div key={i.id} className={`c3 ${stands ? "k" : i.outcome === "merged" ? "m" : "d"}${i.id === idea.id ? " hot" : ""}`}><strong>{i.name}</strong>
                        <span>{stands ? `Kept${i.free_checked_on ? `. We found no free version on ${fullDate(i.free_checked_on)}.` : ""}` : `${capital(i.outcome)}. ${i.outcome_note}`}{!stands && i.free_link && <> <Out to={i.free_link}>See it</Out></>}</span></div>
                    );
                  })}</div>
                ))}</div>
              </>}

              {step === 4 && <>{head(4, <More title="How do we choose a form?">Pick a form that fits how long the news will matter. News that fades fast needs something quick to build. Other forms to consider: a booklet or a pitch deck.</More>)}
                <div className="r4">{(Object.keys(DOES) as Does[]).map((d) => (
                  <div key={d}><h3>{DOES[d].name}</h3><p className="mu">{DOES[d].what}</p>{standing.filter((i) => i.does === d).map((i) => <div key={i.id} className="i4"><strong>{i.name}</strong><span>Form: {i.form}</span></div>)}{!standing.some((i) => i.does === d) && <div className="i4"><span>None this time.</span></div>}</div>
                ))}</div>
              </>}

              {step === 5 && <>{head(5, <More title="How is this used?">Effort and timing only rule ideas out. Proof sets the order, in the next step.</More>)}
                <div className="r5">
                  <div className="ch5" />{(Object.keys(EFFORT) as Effort[]).map((e) => <div key={e} className="ch5"><h3>{EFFORT[e].name}</h3><p className="mu">{EFFORT[e].what}</p></div>)}
                  {(Object.keys(TIMING) as Timing[]).map((t) => [
                    <div key={t} className="rh"><h3>{TIMING[t].name}</h3><p className="mu">{TIMING[t].what}</p></div>,
                    ...(Object.keys(EFFORT) as Effort[]).map((e) => {
                      const here = standing.filter((i) => i.effort === e && i.timing === t), out = e === "several_weeks" && t === "soon";
                      return <div key={t + e} className={out ? "x no" : "x"} data-e={EFFORT[e].name}>{here.map((i) => <b key={i.id}>{i.name}</b>)}{out ? <p>{here.length ? "Ruled out: the news would be old before it is ready." : "An idea here is ruled out: the news would be old before it is ready."}</p> : !here.length && <p>No idea landed here this time.</p>}</div>;
                    }),
                  ])}
                </div>
                <p style={{ marginTop: 20, fontSize: 18 }}>{late.length ? <><strong>{list(late.map((i) => i.name))} {late.length === 1 ? "was" : "were"} ruled out,</strong> because the news will move on first.</> : <><strong>Nothing was ruled out this time,</strong> because {standing.some((i) => i.timing === "soon") ? "no idea was both slow to make and about to be old news" : `all ${lower(count(signals.length))} signals move slowly`}.</>}</p>
              </>}

              {step === 6 && <>{head(6, <><More title="How we score it">The value score says how strongly the best real example of the same kind of idea proved its value, out of 100. It judges that example, not the idea itself, and the scores are our judgement. An idea with evidence of the problem only does not count. You could fairly choose differently.</More>{compared.fresh.length > 0 && <More title="What we compared">We compared {compared.total} ideas from {lower(count(compared.signals))} signals. New this time: {list(compared.fresh)}.{compared.close.length > 0 && <> Close behind: {list(compared.close.map((c) => `${c.name} (${c.points})`))}.</>}{compared.aside.length > 0 && <><br /><br /><b>No longer shown:</b></>}{compared.aside.map((a) => <span key={a.name}><br />{a.name}. {a.why}</span>)}</More>}</>)}
                {best.length < 3 && <p style={{ marginBottom: 14 }}>{best.length ? `Only ${lower(count(best.length))} ${best.length === 1 ? "idea" : "ideas"} had real proof this time.` : "No idea had real proof this time."}</p>}
                <div className="r6">{best.map((b, n) => { const i = pathOf(b); return (
                  <div key={b.path_id} className="ln6">
                    {[["Signal", signalOf(i).name], ["Way of looking", ANGLE_WORDS[i.angle].name], ["Shape", shape(i)], ["Work and timing", work(i)]].map(([label, words]) => <div key={label} className="s6"><small>{label}</small>{words}</div>)}
                    <div className="f6"><div>{n === 0 && <p className="tp6">Strongest proof</p>}<h3>{b.title}</h3></div><p className="sc6">{i.example_points}<small>value score, out of 100</small></p><p>{i.example_note}{i.standing && <strong className="st6">{i.standing}</strong>}</p><button type="button" className="bt" aria-pressed={chosen === b.path_id} onClick={() => choose(b.path_id)}>{chosen === b.path_id ? "Chosen, see below" : "Choose this idea"}</button></div>
                  </div>
                ); })}</div>
              </>}

              {step === 7 && <>{head(7, <More title="How does it work?">Tap a choice or write your own. No AI is used, and nothing you type is saved.</More>)}<OwnIdea {...{ part, setPart, own, setOwn, choices, themes }} /></>}
            </div>
            <div className="bk"><button type="button" className="b2" onClick={back}>Back</button><span className="mu">{HINT[step - 1]}</span>{nextName && <button type="button" className="bt" onClick={next}>Next: {step === 1 ? "Look at it four ways" : nextName}</button>}</div>
          </>}
        </div>
      </section>
      {clouds}
      {sample && <div className="w"><p className="sm mu" style={{ paddingBottom: 18 }}><span className="smp">Sample</span> The ideas and scores are examples. The first monthly update replaces them.</p></div>}
      <div id="way" ref={way}>
        {picked && <Way b={picked} drawn={drawn} lane={best.indexOf(picked)} lanes={best.length} path={[signalOf(pathOf(picked)).name, ANGLE_WORDS[pathOf(picked).angle].name, lower(shape(pathOf(picked))), lower(work(pathOf(picked)))]} theme={signalOf(pathOf(picked)).theme} says={pathOf(picked).says}
          others={best.filter((b) => b !== picked).map((b) => <button key={b.path_id} type="button" onClick={() => choose(b.path_id)}>{b.title}</button>)} />}
      </div>
    </>
  );
}

const FADE = "linear-gradient(90deg,transparent,#000 14%)";
const laneY = (n: number, of: number) => Math.round(of < 2 ? 125 : 25 + (200 * n) / (of - 1));

/** The chosen idea in full: its own line lights up, and the other two stay in reach. */
function Way({ b, drawn, lane, lanes, path, theme, says, others }: { b: BestIdea; drawn: boolean; lane: number; lanes: number; path: string[]; theme: string; says: string; others: ReactNode[] }) {
  const y = [28, 125, 222];
  const line = (n: number, lit: boolean) => `M60 125C190 125 190 ${y[n]} 300 ${y[n]}${lit ? `C420 ${y[n]} 420 125 528 125` : "H350"}`;
  const items = (words: string[]) => <ul>{words.map((x) => <li key={x}>{x}</li>)}</ul>;
  const under = { marginTop: 8 }, then = { marginTop: 6 };
  return (
    <>
      <section className="stg dk"><div className="w ov2">{drawn && <>
        <svg aria-hidden="true" viewBox="0 0 560 250">{[0, 1, 2].filter((n) => n !== lane && n < lanes).map((n) => <path key={n} d={line(n, false)} fill="none" stroke="#7C8798" strokeWidth="2" opacity=".45" />)}<path className="lit gl" d={line(lane, true)} fill="none" stroke="#5CC09B" strokeWidth="16" opacity=".22" strokeLinecap="round" /><path className="lit" d={line(lane, true)} fill="none" stroke="#5CC09B" strokeWidth="4" /><circle cx="60" cy="125" r="26" fill="none" stroke="#5CC09B" strokeOpacity=".5" /><circle cx="60" cy="125" r="13" fill="#5CC09B" /></svg>
        <div className="grw"><p className="mu">You chose</p><h2 className="big1" tabIndex={-1} id="ttl">{b.title}</h2><p className="in">{says}</p><p className="mu" style={{ marginTop: 18 }}>How we got here: {path.join(" → ")}</p><p className="mu">Theme behind it: {theme}</p></div>
      </>}</div></section>
      <section className="w">
        <div className="oth">{others.length > 0 && <span className="mu">Change your mind? Switch to</span>}{others}</div>
        <div className="g3"><div><h3>The problem</h3><p>{b.problem}</p></div><div><h3>Who would pay</h3><p>{b.who_pays}</p></div><div><h3>Why now</h3><p>{b.why_now}</p></div></div>
        <div className="sp">
          <div className="ai dk"><h2>What AI does</h2><p className="mu" style={under}>The work software can take on.</p>{items(b.ai_does)}</div>
          <div className="hu"><h2>What people do</h2><p className="mu" style={under}>The work and decisions that stay with people.</p>{items(b.people_do)}</div>
        </div>
        <div className="two">
          <div><h2>What you need</h2><p className="mu" style={under}>Tools, data and skills to start.</p><ul>{b.resources.map((r) => <li key={r.name}><strong>{r.name}</strong><p>{r.what}</p>{r.link && <Out to={r.link} as="ln sm">Open it</Out>}</li>)}</ul></div>
          <div><h2>Who has done this</h2><p className="mu" style={under}>The closest real example, and a warning.</p><ul>
            <li><strong>{b.similar_example.who}</strong><p>{b.similar_example.found}</p><p className="mu" style={then}>{b.similar_example.limits}</p><Out to={b.similar_example.link} as="ln sm">Read the source</Out></li>
            <li><strong>A warning: {b.warning_case.who}</strong><p>{b.warning_case.found}</p><p className="mu" style={then}>What to do differently: {b.warning_case.instead}</p><Out to={b.warning_case.link} as="ln sm">Read the source</Out>{b.warning_case.news && <> <Out to={b.warning_case.news} as="ln sm">Read the news report</Out></>}</li>
          </ul></div>
        </div>
        <div className="fst">
          <div className="wh"><h2>First test</h2><p className="mu" style={under}>The cheapest way to find out if it works.</p><p className="q">{b.first_test}</p><p><strong>Stop if:</strong> {b.proves_it_wrong}</p></div>
          <div><h2>Your way in</h2><p className="mu" style={under}>How someone in your role could use this idea.</p><ul style={{ padding: 0, marginTop: 20 }}>{(["consultant", "engineer", "student"] as const).map((r) => <li key={r} style={{ listStyle: "none", borderTop: "1px solid #A9B4C1", padding: "16px 0" }}><strong>{capital(r)}</strong><p>{b.role_uses[r]}</p></li>)}</ul></div>
        </div>
      </section>
    </>
  );
}
