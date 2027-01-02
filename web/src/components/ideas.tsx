"use client";
// The Ideas page: the opening, the seven steps, and the brief of an idea. The visitor does the choosing; we only give information.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ANGLE_WORDS, ANGLES, DOES, EFFORT, TIMING, WORTH, byProof, keepOwn, lower, move, optionKey, standingOf, type Choice, type Does, type Effort, type IdeaOption, type IdeaSignal, type Own, type Timing } from "../lib/ideas.ts";
import type { Kind } from "../lib/rating.ts";
import { count } from "../lib/words.ts";
import { IdeaBrief } from "./idea-brief.tsx";
import { FirstMoment, useOpening } from "./motion.tsx";
import { OwnIdea, PARTS } from "./own-idea.tsx";

type Props = { sample: boolean; signals: IdeaSignal[]; choices: Choice[]; themes: string[]; header: ReactNode; sky: ReactNode; clouds: ReactNode; /** The tangled lines of news. */ tangle: ReactNode; /** From the address, so each step can be linked to. */ step: number };
export const STEPS = [["Signal", "Start with a signal", "Pick a change worth asking about"], ["Four ways", "Look four ways", "One change can lead to many ideas"], ["Choose", "Choose what to keep", "Pick the ideas you like. The rest drop away."], ["Shape", "Shape it", "Decide what it does and its form"],
  ["Time", "Check the time", "How long it takes, and how soon it matters"], ["Your ideas", "Your best ideas", "The ones you kept, strongest proof first"], ["Your own", "Try your own", "Walk the same steps, and write your own at each one"]] as const;
const HINT = ["Click any signal to follow it.", "Click a way of looking, or switch to another signal.", "", "", "", "Choose an idea to open its brief.", ""];
const KIND: Record<Kind, string> = { opportunity: "Opportunity", risk: "Risk", rule: "Rule" };
const TAG = { recommended: "We recommend", customer: "Customer transformation" };
const NONE_YET = "We found no real example of this yet.";

/** Gold is a filled circle, any other opportunity an open one; a rule is a square and a risk a diamond. */
const mark = (x: IdeaSignal) => (x.kind === "rule" ? "l2" : x.kind === "risk" ? "l3" : x.level === "Gold" ? "l1" : "l0");
/** A button that stays down while it is the chosen one. */
export const on = (yes: boolean) => ({ className: yes ? "on" : "", "aria-pressed": yes });
/** A button that keeps an idea, or lets it go again. The same in every step. */
export const Keep = ({ yes, press, children }: { yes: boolean; press: () => void; children: ReactNode }) => <button type="button" {...on(yes)} onClick={press}><i className="tck" aria-hidden="true">{yes && "✓"}</i>{children}</button>;
const More = ({ title, children }: { title: string; children: ReactNode }) => <details className="xp ov"><summary>{title}</summary><p>{children}</p></details>;
const Out = ({ to, children, as, style }: { to: string; children: ReactNode; as?: string; style?: CSSProperties }) => <a href={to} rel="noreferrer" className={as} style={style}>{children}</a>;

export function Ideas({ sample, signals, choices, themes, header, sky, clouds, tangle, step: first }: Props) {
  const opening = useOpening("ideas-opening", [1500, 3900], first > 0);
  const [step, setStep] = useState(first);
  const [part, setPart] = useState(0);
  const [own, setOwn] = useState<Own>({});
  const all = signals.flatMap((s) => s.options);
  const [at, setAt] = useState(() => ({ signal: Math.max(0, signals.findIndex((s) => s.options.includes(byProof(all)[0]!))), angle: 0 }));
  // What the visitor keeps. It lasts while the page is open, and nothing is chosen for them.
  const [picked, setPicked] = useState<number[]>([]);
  const [timed, setTimed] = useState<number[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const moved = useRef(false), last = useRef<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null), steps = useRef<HTMLDivElement>(null);

  const go = (n: number) => { opening.finish(); moved.current = true; setStep(n); };
  useEffect(() => {
    if (!moved.current) return;
    if (step && steps.current && steps.current.getBoundingClientRect().top < 0) steps.current.scrollIntoView({ block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, [step, part, own.now]);
  /** A brief takes the whole page, so the browser's own Back button closes it too, and the choices stay. */
  const openBrief = (id: number) => { last.current = id; history.pushState(null, "", "/ideas?step=6"); setOpen(id); scrollTo(0, 0); };
  useEffect(() => { const closed = () => setOpen(null); addEventListener("popstate", closed); return () => removeEventListener("popstate", closed); }, []);
  useEffect(() => { if (open === null && last.current !== null) document.getElementById(`o${last.current}`)?.focus(); }, [open]);

  const swap = (list: number[], id: number) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  /** An idea let go in the walkthrough also loses its tick in "Try your own". */
  const letGo = (ids: number[]) => setOwn((was) => ids.filter((id) => was.rated?.[optionKey(id)]?.keep).reduce((o, id) => keepOwn(o, optionKey(id), false), was));
  const time = (id: number) => { setTimed(swap(timed, id)); if (timed.includes(id)) letGo([id]); };
  const pick = (id: number) => { letGo([id]); setPicked(swap(picked, id)); setTimed(timed.filter((x) => x !== id)); };
  const mine = all.filter((i) => picked.includes(i.id)), kept = byProof(mine.filter((i) => timed.includes(i.id)));
  const signalOf = (i: IdeaOption) => signals.find((s) => s.id === i.item_id)!;
  const s = signals[at.signal]!, idea = s.ideas[at.angle]!;
  const switcher = <div className="sw" role="group" aria-label="Signal">{signals.map((x, n) => <button key={x.id} type="button" {...on(n === at.signal)} onClick={() => setAt({ ...at, signal: n })}>{x.name}</button>)}</div>;
  const head = (n: number, more?: ReactNode) => <div className="sh"><h2 ref={heading} tabIndex={-1}>{STEPS[n - 1]![1]}</h2><p className="in">{STEPS[n - 1]![2]}</p>{more}</div>;
  /** Going on needs at least one idea, and the page says so. */
  const stuck = ((step === 3 || step === 4) && !mine.length) || (step === 5 && !kept.length);
  const none = <div className="non"><p>You have no ideas yet.</p><button type="button" className="b2" onClick={() => go(mine.length ? 5 : 3)}>{mine.length ? "Go back to Check the time" : "Go back and choose some"}</button></div>;
  const y = 44 + 100 * at.angle;

  /** "Try your own" has parts of its own, and from Shape on it goes through the visitor's ideas one by one. */
  const show = (n: number, now?: string) => { moved.current = true; setPart(n); setOwn({ ...own, now }); };
  const on7 = step === 7 ? move(own, part, 1, kept) : null, back7 = step === 7 ? move(own, part, -1, kept) : null;
  const back = () => (back7 ? show(back7.part, back7.now) : go(step - 1));
  const next = () => (on7 ? show(on7.part, on7.now) : go(step + 1));
  const nextName = step === 7 ? on7 && (on7.now ? "Next idea" : `Next: ${PARTS[on7.part]}`) : `Next: ${step === 1 ? "Look at it four ways" : STEPS[step]?.[1]}`;

  const brief = all.find((i) => i.id === open);
  if (brief) return <IdeaBrief key={brief.id} idea={brief} signal={signalOf(brief).name} header={header} close={() => history.back()} />;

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
                <button type="button" className="b2" onClick={() => go(3)}>See our recommendations</button>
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

              {step === 3 && <>{head(3)}
                <div className="cnt"><span><b>{mine.length}</b>of {all.length} chosen</span>{mine.length > 0 && <button type="button" className="clr" onClick={() => { letGo(picked); setPicked([]); setTimed([]); heading.current?.focus({ preventScroll: true }); }}>Clear</button>}</div>
                <div className="opts">{signals.map((x) => (
                  <div key={x.id} role="group" aria-labelledby={`s${x.id}`}><h3 id={`s${x.id}`}>{x.name}</h3>{x.options.map((i) => (
                    <div key={i.id} className={`opt${picked.includes(i.id) ? " kp" : ""}`}>
                      <Keep yes={picked.includes(i.id)} press={() => pick(i.id)}><span><strong>{i.name}</strong> <span>{i.says}</span>{i.tag && <> <em className={i.tag}>{TAG[i.tag]}</em></>}</span></Keep>
                      {i.good_to_know && <p>Good to know: {i.good_to_know}</p>}
                    </div>
                  ))}</div>
                ))}</div>
              </>}

              {step === 4 && <>{head(4, <More title="How do we choose a form?">Pick a form that fits how long the news will matter. News that fades fast needs something quick to build. Other forms to consider: a booklet or a pitch deck.</More>)}
                {mine.length ? <>
                  <div className="r4">{(Object.keys(DOES) as Does[]).map((d) => (
                    <div key={d}><h3>{DOES[d].name}</h3><p className="mu">{DOES[d].what}</p>{mine.filter((i) => i.does === d).map((i) => <div key={i.id} className="i4"><strong>{i.name}</strong><span>Form: {i.form}</span></div>)}{!mine.some((i) => i.does === d) && <div className="i4"><span>None of yours.</span></div>}</div>
                  ))}</div>
                  {mine.some((i) => !i.does) && <div className="uns"><h3>Not worked out yet</h3><div>{mine.filter((i) => !i.does).map((i) => <div key={i.id} className="i4"><strong>{i.name}</strong></div>)}</div></div>}
                </> : none}
              </>}

              {step === 5 && <>{head(5, mine.some((i) => i.estimated) && <More title="How sure are the times?">We checked them for the ideas we recommend. For the others they are quick estimates.</More>)}
                {mine.length ? <>
                  <div className="cnt"><span><b>{kept.length}</b>of {mine.length} chosen. Pick the ones to take forward, the same way as before.</span></div>
                  <div className="r5">
                    <div className="ch5" />{(Object.keys(EFFORT) as Effort[]).map((e) => <div key={e} className="ch5"><h3>{EFFORT[e].name}</h3><p className="mu">{EFFORT[e].what}</p></div>)}
                    {(Object.keys(TIMING) as Timing[]).map((t) => [
                      <div key={t} className="rh"><h3>{TIMING[t].name}</h3><p className="mu">{TIMING[t].what}</p></div>,
                      ...(Object.keys(EFFORT) as Effort[]).map((e) => (
                        <div key={t + e} className="x" data-e={EFFORT[e].name}><h4>{WORTH[t][e].name}</h4><p>{WORTH[t][e].says}</p>
                          <div className="chs">{mine.filter((i) => i.effort === e && i.timing === t).map((i) => <Keep key={i.id} yes={timed.includes(i.id)} press={() => time(i.id)}>{i.name}</Keep>)}</div></div>
                      )),
                    ])}
                  </div>
                </> : none}
              </>}

              {step === 6 && <>{head(6, kept.length > 0 && <More title="How we score it">The value score says how strongly the best real example of the same kind of idea proved its value, out of 100. It judges that example, not the idea itself, and the scores are our judgement. An idea with evidence of the problem only does not count. You could fairly choose differently.</More>)}
                {kept.length ? <div className="r6">{kept.map((i, n) => (
                  <div key={i.id} className="ln6">
                    {[["Signal", signalOf(i).name], ["Shape", i.does ? `${DOES[i.does].name}, as a ${i.form}` : "Not worked out yet"], ["Time", WORTH[i.timing][i.effort].name]].map(([label, words]) => <div key={label} className="s6"><small>{label}</small>{words}</div>)}
                    <div className="f6"><div>{n === 0 && i.points && <p className="tp6">Strongest proof</p>}<h3>{i.name}</h3></div><p className="sc6">{i.points}<small>{i.points ? "value score, out of 100" : i.tag === "recommended" ? "No score" : "Score not checked yet"}</small></p>
                      <p>{i.example ?? (i.tag === "recommended" ? NONE_YET : i.says)}{standingOf(kept, n) && <strong className="st6">{standingOf(kept, n)}</strong>}</p><button type="button" className="bt" id={`o${i.id}`} aria-label={`Choose this idea: ${i.name}`} onClick={() => openBrief(i.id)}>Choose this idea</button></div>
                  </div>
                ))}</div> : none}
              </>}

              {step === 7 && <>{head(7, <More title="How does it work?">Tap a choice or write your own. No AI is used, and nothing you type is saved.</More>)}<OwnIdea {...{ part, show, own, setOwn, choices, themes }} brought={kept} toIdeas={() => go(3)} /></>}
            </div>
            <div className="bk"><button type="button" className="b2" onClick={back}>Back</button><span className={stuck ? "mu why" : "mu"}>{stuck ? "Choose at least one idea to go on." : step === 6 && !kept.length ? "" : HINT[step - 1]}</span>{nextName && <button type="button" className="bt" disabled={stuck} onClick={next}>{nextName}</button>}</div>
          </>}
        </div>
      </section>
      {clouds}
      <div className="w"><p className="sm mu" style={{ paddingBottom: 18 }}>{sample ? <><span className="smp">Sample</span> The ideas and scores are examples. The first monthly update replaces them.</> : "The scores are our judgement, and some times are estimates."}</p></div>
    </>
  );
}

const FADE = "linear-gradient(90deg,transparent,#000 14%)";
const laneY = (n: number, of: number) => Math.round(of < 2 ? 125 : 25 + (200 * n) / (of - 1));
