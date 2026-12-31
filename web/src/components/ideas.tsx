"use client";
// The Ideas page: the opening, the seven steps, and the way forward for the idea a visitor chooses.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ANGLE_WORDS, ANGLES, DOES, EFFORT, TIMING, lower, type BestIdea, type Choice, type Does, type Effort, type IdeaSignal, type Own, type PathIdea, type Timing } from "../lib/ideas.ts";
import type { Kind } from "../lib/rating.ts";
import { count, fullDate, list } from "../lib/words.ts";
import { calm, useOpening } from "./motion.tsx";
import { OwnIdea, PARTS } from "./own-idea.tsx";
import { Clouds, Sky } from "./shell.tsx";

type Props = { sample: boolean; signals: IdeaSignal[]; best: BestIdea[]; choices: Choice[]; themes: string[]; header: ReactNode; /** From the address, so each step can be linked to. */ step: number };
export const STEPS = [["Signal", "Start with a signal", "Pick a change worth asking about"], ["Four ways", "Look four ways", "One change can lead to many ideas"], ["Drop", "Drop the weak ones", "Leave out ideas that will not hold up"], ["Shape", "Shape it", "Decide what it does and its form"],
  ["Weigh", "Weigh it", "How much work, and how soon it matters"], ["Best guess", "Our best guess", "Not the only answer, but where we’d start"], ["Your own", "Try your own", "Use the same steps on your own idea"]] as const;
const HINT = ["Click any signal to follow it.", "Click a way of looking, or switch to another signal.", "The green outline marks the idea you were just reading.", "", "", "Choose an idea to see it in full.", ""];
const KIND: Record<Kind, string> = { opportunity: "Opportunity", risk: "Risk", rule: "Rule" };
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** Round for an opportunity, a diamond for a risk, a square for a rule. Hollow means its proof is still weak. */
export const KindMark = ({ kind, gold, hollow }: { kind: Kind | null; gold?: boolean; hollow?: boolean }) => <i className={`kind ${kind ?? "none"}`} data-gold={gold || undefined} data-hollow={hollow || undefined} aria-hidden="true" />;
const More = ({ title, children }: { title: string; children: ReactNode }) => <details className="more"><summary>{title}</summary><p>{children}</p></details>;
const Out = ({ to, children }: { to: string; children: ReactNode }) => <a href={to} rel="noreferrer">{children}</a>;

/** News as a tangle: waves that settle into one point. Drawn from a sum, so it is the same every time. */
const TANGLE = Array.from({ length: 11 }, (_, n) => {
  const points = Array.from({ length: 121 }, (_, i) => {
    const t = i / 120, calmer = (1 - t) ** 0.8;
    return `${(-20 + 420 * t).toFixed(1)} ${(125 + calmer * (70 * Math.sin(n * 2.1 + t * (9 + (n % 4) * 3)) + 45 * Math.sin(n * 1.3 + t * (17 + (n % 3) * 5)))).toFixed(1)}`;
  });
  return `M${points.join("L")}`;
});

export function Ideas({ sample, signals, best, choices, themes, header, step: first }: Props) {
  const opening = useOpening("ideas-opening", [1500, 3900], first > 0);
  const [step, setStep] = useState(first);
  const [part, setPart] = useState(0);
  const [own, setOwn] = useState<Own>({});
  const topId = best[0]?.path_id;
  const [at, setAt] = useState(() => ({ signal: Math.max(0, signals.findIndex((s) => s.ideas.some((i) => i.id === topId))), angle: 0 }));
  const [chosen, setChosen] = useState<number | null>(null);
  const moved = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null), steps = useRef<HTMLDivElement>(null), way = useRef<HTMLElement>(null);

  const go = (n: number) => { opening.finish(); moved.current = true; setStep(n); if (n !== 6) setChosen(null); };
  useEffect(() => {
    if (!moved.current) return;
    if (step && steps.current && steps.current.getBoundingClientRect().top < 0) steps.current.scrollIntoView({ block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, [step, part]);
  useEffect(() => { if (chosen !== null) { way.current?.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" }); way.current?.querySelector("h2")?.focus({ preventScroll: true }); } }, [chosen]);

  const all = signals.flatMap((s) => s.ideas);
  const signalOf = (i: PathIdea) => signals.find((s) => s.id === i.item_id)!;
  const kept = all.filter((i) => i.outcome === "kept"), late = all.filter((i) => i.reason === "too_slow");
  const standing = [...kept, ...late]; // step 3 comes before weighing, so ideas that were only too slow still stand
  const s = signals[at.signal]!, idea = s.ideas[at.angle]!;
  const picked = best.find((b) => b.path_id === chosen);
  const pathOf = (b: BestIdea) => all.find((i) => i.id === b.path_id)!;
  const shape = (i: PathIdea) => `${DOES[i.does!].name}, as a ${i.form}`;
  const work = (i: PathIdea) => `${EFFORT[i.effort!].name}, ${lower(TIMING[i.timing!].name)}`;
  const levelLine = (x: IdeaSignal) => <span className="level"><KindMark kind={x.kind} gold={x.level === "Gold"} hollow={x.hollow} />{x.kind ? `${KIND[x.kind]}: ` : ""}{x.level}</span>;
  const switcher = <div className="switch" role="group" aria-label="Signal">{signals.map((x, n) => <button key={x.id} type="button" aria-pressed={n === at.signal} onClick={() => setAt({ ...at, signal: n })}>{x.name}</button>)}</div>;
  const head = (n: number, more?: ReactNode) => <div className="step-head"><h2 ref={heading} tabIndex={-1}>{STEPS[n - 1]![1]}</h2><p>{STEPS[n - 1]![2]}</p>{more}</div>;

  const back = () => { if (step === 7 && part) { moved.current = true; setPart(part - 1); } else go(step - 1); };
  const next = () => { if (step === 7) { moved.current = true; setPart(part + 1); } else go(step + 1); };
  const nextName = step === 7 ? PARTS[part + 1] : STEPS[step]?.[1];

  return (
    <>
      <section className="first-view" data-step={opening.step} data-done={opening.done || undefined}>
        <Sky seed={7} />
        {header}
        {step === 0 && (
          <div className="w start">
            <div>
              <h1>Ideas</h1>
              <p className="under-title">See how an idea is made, then make yours</p>
              <p className="line">A lot of news.<br />Find an idea in it.</p>
              <div className="start-buttons">
                <button type="button" className="main-button" onClick={() => go(1)}>Start the walkthrough</button>
                <button type="button" className="other-button" onClick={() => go(6)}>See our best guess</button>
                <button type="button" className="other-button" onClick={() => go(7)}>Try your own</button>
              </div>
              <button type="button" className="pill skip-opening" onClick={opening.done ? opening.play : opening.finish}>{opening.done ? "Replay the opening" : "Skip the opening"}</button>
            </div>
            <div className="tangle" key={String(opening.done && opening.step)}>
              <svg role="img" aria-label={`Many tangled lines of news meet at one point and leave as ${lower(count(signals.length))} signals`} viewBox="0 0 860 250">
                <g className="knot">{TANGLE.map((d) => <path key={d} d={d} />)}</g>
                {signals.map((x, n) => <path key={x.id} className="strand" d={`M400 125C450 125 450 ${laneY(n, signals.length)} 520 ${laneY(n, signals.length)}H555`} />)}
                <g className="point"><circle cx="400" cy="125" r="26" /><circle cx="400" cy="125" r="13" /></g>
              </svg>
              <div className="ends">{signals.map((x, n) => <button key={x.id} type="button" style={{ "--y": `${laneY(n, signals.length) / 2.5}%` } as CSSProperties} onClick={() => { setAt({ signal: n, angle: 0 }); go(1); }}>{x.name}</button>)}</div>
            </div>
            <noscript><p className="plain-steps">Each step also opens as its own page: {STEPS.map(([, name], n) => <a key={name} href={`/ideas?step=${n + 1}`}>{name}</a>)}</p></noscript>
          </div>
        )}
        {step > 0 && (
          <div className="w walk" ref={steps}>
            <h1 className="sr">Ideas</h1>
            <div className="step-row" role="group" aria-label="Steps" style={{ "--done": `${((step - 1) / 7) * 100 + 1.4}%` } as CSSProperties}>
              {STEPS.map(([short, name], n) => <button key={name} type="button" data-past={n + 1 < step || undefined} aria-current={n + 1 === step ? "step" : undefined} onClick={() => go(n + 1)}><i className="sr">Step </i><b>{n + 1}</b> <span>{short}</span></button>)}
            </div>
            <div className="one-step" key={step}>
              {step === 1 && <>{head(1)}<div className="signal-cards">{signals.map((x, n) => (
                <button key={x.id} type="button" aria-pressed={n === at.signal} onClick={() => setAt({ signal: n, angle: 0 })}><span><strong className="sf">{x.name}</strong>{levelLine(x)}</span><span className="question">{x.question}</span></button>
              ))}</div></>}

              {step === 2 && <>{head(2)}{switcher}
                <div className="ways">
                  <svg className="wires" viewBox="0 0 110 400" preserveAspectRatio="none" aria-hidden="true">{ANGLES.map((a, n) => <path key={a} data-on={n === at.angle || undefined} d={`M0 200C60 200 40 ${50 + 100 * n} 110 ${50 + 100 * n}`} />)}</svg>
                  <div className="angles">{ANGLES.map((a, n) => <button key={a} type="button" aria-pressed={n === at.angle} onClick={() => setAt({ ...at, angle: n })}><strong className="sf">{ANGLE_WORDS[a].name}</strong><span>{ANGLE_WORDS[a].what}</span></button>)}</div>
                  <svg className="wires" viewBox="0 0 70 400" preserveAspectRatio="none" aria-hidden="true"><path data-on d={`M0 ${50 + 100 * at.angle}C40 ${50 + 100 * at.angle} 30 200 70 200`} /></svg>
                  <div className="answer" aria-live="polite"><p className="small-name">What we saw</p><p className="words">{idea.saw}</p>{idea.saw_link && <Out to={idea.saw_link}>Read the source</Out>}<hr /><p className="small-name">The idea it gave us</p><h3>{idea.name}</h3><p className="words">{idea.says}</p></div>
                </div>
              </>}

              {step === 3 && <>{head(3, <More title="Why drop an idea?">We leave out an idea if a free version exists, the evidence points against it, or it would be guesswork.</More>)}
                <div className="counts"><span><b>{all.length}</b>ideas from {lower(count(signals.length))} signals</span><span><b>{standing.length}</b>kept</span><span><b>{all.filter((i) => i.outcome === "merged").length}</b>merged into another idea</span><span><b>{all.length - standing.length - all.filter((i) => i.outcome === "merged").length}</b>dropped</span></div>
                <div className="verdicts" style={{ "--many": signals.length } as CSSProperties}>{signals.map((x) => (
                  <div key={x.id}><h3>{x.name}</h3>{x.ideas.map((i) => {
                    const stands = standing.includes(i);
                    return (
                      <div key={i.id} className="verdict-card" data-outcome={stands ? "kept" : i.outcome} data-here={i.id === idea.id || undefined}><strong>{i.name}</strong>
                        <span>{stands ? `Kept.${i.free_checked_on ? ` We found no free version on ${fullDate(i.free_checked_on)}.` : ""}` : `${capital(i.outcome)}. ${i.outcome_note}`} {!stands && i.free_link && <Out to={i.free_link}>See it</Out>}</span></div>
                    );
                  })}</div>
                ))}</div>
                {standing.some((i) => !i.free_checked_on) && <p className="aside">{standing.every((i) => !i.free_checked_on) ? "We have not yet searched for free versions of the ideas we kept." : "Where no date is given, we have not yet searched for a free version."}</p>}
              </>}

              {step === 4 && <>{head(4, <More title="How do we choose a form?">Pick a form that fits how long the news will matter. News that fades fast needs something quick to build. Other forms to consider: a booklet or a pitch deck.</More>)}
                <div className="shapes">{(Object.keys(DOES) as Does[]).map((d) => (
                  <div key={d}><h3>{DOES[d].name}</h3><p>{DOES[d].what}</p>{standing.filter((i) => i.does === d).map((i) => <div key={i.id} className="shaped"><strong className="sf">{i.name}</strong><span>Form: {i.form}</span></div>)}{!standing.some((i) => i.does === d) && <p className="none">None this time.</p>}</div>
                ))}</div>
              </>}

              {step === 5 && <>{head(5, <More title="How is this used?">Effort and timing only rule ideas out. Proof sets the order, in the next step.</More>)}
                <div className="weigh-grid">
                  <div className="corner" />{(Object.keys(EFFORT) as Effort[]).map((e) => <div key={e} className="weigh-column"><h3>{EFFORT[e].name}</h3><p>{EFFORT[e].what}</p></div>)}
                  {(Object.keys(TIMING) as Timing[]).map((t) => [
                    <div key={t} className="weigh-row"><h3>{TIMING[t].name}</h3><p>{TIMING[t].what}</p></div>,
                    ...(Object.keys(EFFORT) as Effort[]).map((e) => {
                      const here = standing.filter((i) => i.effort === e && i.timing === t), out = e === "several_weeks" && t === "soon";
                      return <div key={t + e} className="weigh-cell" data-out={out || undefined}><small>{EFFORT[e].name}</small>{here.map((i) => <b key={i.id}>{i.name}</b>)}{out ? <p>{here.length ? "Ruled out: the news would be old before it is ready." : "An idea here is ruled out: the news would be old before it is ready."}</p> : !here.length && <p>No idea landed here this time.</p>}</div>;
                    }),
                  ])}
                </div>
                <p className="verdict-line">{late.length ? <><strong>{list(late.map((i) => i.name))} {late.length === 1 ? "was" : "were"} ruled out,</strong> because the news will move on first.</> : <><strong>Nothing was ruled out this time,</strong> because no idea was both slow to make and about to be old news.</>}</p>
              </>}

              {step === 6 && <>{head(6, <More title="How we score it">The value score says how strongly the best real example of the same kind of idea proved its value, out of 100. It judges that example, not the idea itself, and the scores are our judgement. An idea with evidence of the problem only does not count. You could fairly choose differently.</More>)}
                {best.length < 3 && <p className="aside">{best.length ? `Only ${lower(count(best.length))} ${best.length === 1 ? "idea" : "ideas"} had real proof this time.` : "No idea had real proof this time."}</p>}
                <div className="guesses">{best.map((b, n) => { const i = pathOf(b), from = signalOf(i); return (
                  <div key={b.path_id} className="guess">
                    {[["Signal", from.name], ["Way of looking", ANGLE_WORDS[i.angle].name], ["Shape", shape(i)], ["Work and timing", work(i)]].map(([label, words]) => <div key={label} className="stop"><small>{label}</small>{words}</div>)}
                    <div className="guess-card"><div>{n === 0 && <p className="strongest">Strongest proof</p>}<h3>{b.title}</h3></div><p className="score">{i.example_points}<small>value score, out of 100</small></p><p>{i.example_note}</p><button type="button" className="main-button" aria-pressed={chosen === b.path_id} onClick={() => setChosen(b.path_id)}>{chosen === b.path_id ? "Chosen, see below" : "Choose this idea"}</button></div>
                  </div>
                ); })}</div>
              </>}

              {step === 7 && <>{head(7, <More title="How does it work?">Tap a choice or write your own. No AI is used, and nothing you type is saved.</More>)}<OwnIdea {...{ part, setPart, own, setOwn, choices, themes }} /></>}
            </div>
            <div className="back-next"><button type="button" className="other-button" onClick={back}>Back</button><span>{HINT[step - 1]}</span>{nextName ? <button type="button" className="main-button" onClick={next}>Next: {step === 7 || step === 1 ? nextName === "Look four ways" ? "Look at it four ways" : nextName : nextName}</button> : <i />}</div>
          </div>
        )}
      </section>
      <Clouds />
      {sample && <p className="w sample-line"><span className="sample">Sample</span> The ideas and scores are examples. The first monthly update replaces them.</p>}
      {picked && <Way ref={way} key={picked.path_id} b={picked} lane={best.indexOf(picked)} path={[signalOf(pathOf(picked)).name, ANGLE_WORDS[pathOf(picked).angle].name, lower(shape(pathOf(picked))), lower(work(pathOf(picked)))]} theme={signalOf(pathOf(picked)).theme} says={pathOf(picked).says}
        others={best.filter((b) => b !== picked).map((b) => <button key={b.path_id} type="button" className="other-button" onClick={() => setChosen(b.path_id)}>{b.title}</button>)} />}
    </>
  );
}

const laneY = (n: number, of: number) => Math.round(of < 2 ? 125 : 25 + (200 * n) / (of - 1));

/** The chosen idea in full: its own line lights up, and the other two stay in reach. */
function Way({ b, lane, path, theme, says, others, ref }: { b: BestIdea; lane: number; path: string[]; theme: string; says: string; others: ReactNode[]; ref: React.Ref<HTMLElement> }) {
  const y = [28, 125, 222];
  const line = (n: number, on: boolean) => `M60 125C190 125 190 ${y[n]} 300 ${y[n]}${on ? `C420 ${y[n]} 420 125 528 125` : "H350"}`;
  const items = (words: string[]) => <ul>{words.map((x) => <li key={x}>{x}</li>)}</ul>;
  return (
    <section className="way" ref={ref} aria-label={b.title}>
      <div className="chosen"><div className="w">
        <svg viewBox="0 0 560 250" aria-hidden="true">{[0, 1, 2].filter((n) => n !== lane).map((n) => <path key={n} className="quiet" d={line(n, false)} />)}<path className="glow" d={line(lane, true)} /><path className="lit" d={line(lane, true)} /><circle cx="60" cy="125" r="26" /><circle cx="60" cy="125" r="13" /></svg>
        <div className="grows"><p>You chose</p><h2 tabIndex={-1}>{b.title}</h2><p className="words">{says}</p><p>How we got here: {path.join(", then ")}</p><p>Theme behind it: {theme}</p></div>
      </div></div>
      <div className="w">
        {others.length > 0 && <div className="others"><span>Change your mind? Switch to</span>{others}</div>}
        <div className="three"><div><h3>The problem</h3><p>{b.problem}</p></div><div><h3>Who would pay</h3><p>{b.who_pays}</p></div><div><h3>Why now</h3><p>{b.why_now}</p></div></div>
        <div className="who-does"><div className="ai"><h2>What AI does</h2><p>The work software can take on.</p>{items(b.ai_does)}</div><div><h2>What people do</h2><p>The work and decisions that stay with people.</p>{items(b.people_do)}</div></div>
        <div className="halves">
          <div><h2>What you need</h2><p>Tools, data and skills to start.</p><ul>{b.resources.map((r) => <li key={r.name}><strong>{r.name}</strong><p>{r.what}</p>{r.link && <Out to={r.link}>Open it</Out>}</li>)}</ul></div>
          <div><h2>Who has done this</h2><p>The closest real example, and a warning.</p><ul>
            <li><strong>{b.similar_example.who}</strong><p>{b.similar_example.found}</p><p className="quiet-words">{b.similar_example.limits}</p><Out to={b.similar_example.link}>Read the source</Out></li>
            <li><strong>A warning: {b.warning_case.who}</strong><p>{b.warning_case.found}</p><p className="quiet-words">What to do differently: {b.warning_case.instead}</p><Out to={b.warning_case.link}>Read the source</Out></li>
          </ul></div>
        </div>
        <div className="halves"><div><h2>First test</h2><p>The cheapest way to find out if it works.</p><p className="test">{b.first_test}</p><p className="stop-if"><strong>Stop if:</strong> {b.proves_it_wrong}</p></div>
          <div><h2>Your way in</h2><p>How someone in your role could use this idea.</p><ul>{(["consultant", "engineer", "student"] as const).map((r) => <li key={r}><strong>{capital(r)}</strong><p>{b.role_uses[r]}</p></li>)}</ul></div></div>
      </div>
    </section>
  );
}
