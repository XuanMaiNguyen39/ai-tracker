"use client";
// The top of the Radar page: the opening, the radar with its side panel, and the timeline. Markup and style names are the approved design's.
import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { angle, distance, EDGE, names, outlookAt, point, ringOf, RINGS, type Milestone, type Radar as Data, type Theme } from "../lib/radar.ts";
import { fullDate, monthName, monthYear } from "../lib/words.ts";
import { Help } from "./help.tsx";
import { LOGOS } from "./logos.ts";
import { FirstMoment, useOpening } from "./motion.tsx";
import { Swirl } from "./swirl.tsx";

// The words among circling stars; the logo appears in the middle; its rings spread and the dots show; the radar unfolds and
// the dots land on it while the logo flies home; the name and the menu; then the radar moves aside for everything else.
const OPENING = [7900, 10000, 12200, 13800, 15000];
/** A month with something to read holds longer than a plain update. */
const READ_MS = 5600, PLAIN_MS = 3600;
const COLOURS = { people: "#E87232", business: "#7086F2", technology: "#25A873" } as const;
/** Where each dot flies in from, and how long it waits. */
const FROM = [[28, 185, .13], [-300, -118, .02], [439, 18, .09], [47, 238, .16], [182, -152, .22], [230, 159, .3], [-300, -30, .23], [388, 83, .21], [-78, 117, .3], [-300, 35, .31], [-104, -225, .14]] as const;
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;
const nothing = (s: Data["stops"][number]) => !s.coming && !s.milestones.length && !s.signal;
const Icon = ({ d, size }: { d: string; size: number }) => <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24"><path d={d} fill="currentColor" /></svg>;

export function Radar({ data, header, sky }: { data: Data; header: ReactNode; sky: ReactNode }) {
  const { areas, themes, stops, today, needed } = data;
  const opening = useOpening("radar-opening", OPENING);
  const [chosen, setChosen] = useState<string | null>(null);
  const [area, setArea] = useState<string | null>(null);
  const [stop, setStop] = useState(today);
  const [on, setOn] = useState(false); // the timeline says nothing until the visitor presses Start
  const [held, setHeld] = useState(false);
  const [done, setDone] = useState(false);
  const [playing, setPlaying] = useState(false);
  const now = stops[stop]!, last = stops.length - 1;
  const [helping, setHelping] = useState(false);
  const top = useRef<HTMLElement>(null), disc = useRef<HTMLDivElement>(null), track = useRef<HTMLDivElement>(null);

  // The opening happens in the middle of the screen: work out how far the radar and the logo are from there.
  useBeforePaint(() => {
    const view = top.current, r = disc.current, logo = document.getElementById("png");
    if (!view || !r || !logo) return;
    const forget = () => { for (const name of ["--px", "--py", "--ps"]) logo.style.removeProperty(name); };
    if (opening.step >= 3) return forget();
    if (opening.step > 0) return;
    r.style.setProperty("--rx", "0px"); r.style.setProperty("--ry", "0px");
    const h = logo.parentElement!.getBoundingClientRect(), b = r.getBoundingClientRect(), o = view.getBoundingClientRect(), z = logo.offsetWidth;
    const x = o.left + o.width / 2, y = o.top + Math.min(o.height, innerHeight) / 2;
    r.style.setProperty("--rx", `${x - b.left - b.width / 2}px`); r.style.setProperty("--ry", `${y - b.top - b.height / 2}px`);
    logo.style.setProperty("--px", `${x - (h.left + logo.offsetLeft + z / 2)}px`); logo.style.setProperty("--py", `${y - (h.top + logo.offsetTop + z * 0.42)}px`); logo.style.setProperty("--ps", "1.9");
  }, [opening.step]);

  const see = (i: number) => { const box = track.current; if (box && box.scrollWidth > box.clientWidth) box.scrollLeft = ((i + 0.5) * box.scrollWidth) / stops.length - box.clientWidth / 2; };
  const run = (i: number) => { setStop(i); setPlaying(true); setOn(true); setHeld(false); setDone(false); see(i); };
  const end = (finished: boolean) => { setStop(today); setPlaying(false); setHeld(false); setOn(true); setDone((d) => finished || d); see(today); };
  const go = (to: number) => { const i = Math.max(0, Math.min(last, to)); setStop(i); setPlaying(false); setOn(true); setHeld(true); see(i); };
  // Each stop holds long enough to read, then the next one follows. It ends on today.
  useEffect(() => {
    if (!playing) return;
    const next = setTimeout(() => (stop < last ? run(stop + 1) : end(true)), nothing(now) ? PLAIN_MS : READ_MS);
    return () => clearTimeout(next);
  }, [playing, stop]);

  const month = now.coming ? data.month : now.month;
  const lit = new Set(now.coming ? [] : now.milestones.map((m) => m.theme_id));
  const order = Object.fromEntries(areas.map((a) => [a.id, a.sort_order]));
  const dots = useMemo(() => {
    const from = [...themes].sort((a, b) => Number(a.area_id === "people") - Number(b.area_id === "people") || order[a.area_id]! - order[b.area_id]! || a.place - b.place).map((t) => t.id);
    return names(themes.map((theme) => ({ theme, degrees: angle(order[theme.area_id]!, theme.place), from: FROM[from.indexOf(theme.id) % FROM.length]! })));
  }, [themes]);
  const theme = themes.find((t) => t.id === chosen);
  const teaser = now.coming ? now.milestones[0] : undefined;
  const words = told(data, stop);
  const faint = (t: Theme, off: number) => (area && area !== t.area_id ? off : 1);

  return (
    <>
      <section ref={top} className={`op ${opening.names}`} id="op" suppressHydrationWarning>
        <FirstMoment of="radar-opening" />
        {sky}
        {!opening.done && <Swirl rings />}
        <div className="sto" aria-hidden="true"><p className="c1">New technology arrives every day.</p><p className="c2">Most of it is noise.</p><p className="c3">We listen for the signals that matter.</p></div>
        {header}
        <div className="w fst">
          <div className="ro2"><p className="in">Big tech changes, and how likely they are</p>
            <button type="button" className="hwb nph" onClick={() => setHelping(true)}>How to read it</button>
            <button type="button" className="xb rpl" aria-label={opening.done ? "Replay the opening" : "Skip the opening"} onClick={() => { if (opening.done) { setPlaying(false); setChosen(null); opening.play(); } else opening.finish(); }}>
              <span className="nph">{opening.done ? "Replay the opening" : "Skip the opening"}</span><span className="ph">{opening.done ? "Replay" : "Skip the opening"}</span></button>
            <div className={playing ? "bar fade" : "bar"} role="group" aria-label="Show one area">
              {[{ id: null, name: "All themes" }, ...areas].map((a) => <button key={a.id} type="button" aria-pressed={area === a.id} style={{ borderColor: area === a.id ? "#fff" : "rgba(255,255,255,.26)" }} onClick={() => { setArea(a.id); if (a.id && theme && theme.area_id !== a.id) setChosen(null); }}>{a.id && <i style={{ background: COLOURS[a.id] }} />}{a.name}</button>)}
            </div>
          </div>
          <div className="hro">
            <div className="lft">
              <label className="pk"><select aria-label="Choose a theme" value={chosen ?? ""} onChange={(e) => setChosen(e.target.value || null)}>
                <option value="">Pick a dot, or choose a theme</option>
                {areas.map((a) => <optgroup key={a.id} label={a.name}>{themes.filter((t) => t.area_id === a.id).map((t) => <option key={t.id} value={t.id}>{t.short_name}</option>)}</optgroup>)}
              </select></label>
              <div className="bx">
                <div className={playing ? "cd thm fade" : "cd thm"} aria-live="polite">
                  {!theme ? (
                    <div className="iv"><svg viewBox="0 0 150 70" aria-hidden="true"><circle cx="34" cy="34" r="30" fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth="2" /><circle cx="34" cy="34" r="21" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="2" /><circle cx="34" cy="34" r="12" fill="#E87232" /><path d="M40 40l8 25 5-10 11-3z" fill="#fff" stroke="#0B0F14" strokeWidth="2" strokeLinejoin="round" /></svg>
                      <h2>Pick a dot</h2><p className="nph">Each dot is a big change in technology. Click one to see how likely it is, and why.</p><p className="sm jl">Themes join and leave as the evidence changes.</p><p className="ph">Each dot is a big change in technology.</p></div>
                  ) : (
                    <>
                      <button type="button" className="cls" onClick={() => setChosen(null)}>Close</button><p className="ar"><i style={{ background: COLOURS[theme.area_id] }} />{areas.find((a) => a.id === theme.area_id)!.name}</p>
                      <h2>{theme.short_name}</h2><p className="wt mu sm">{theme.meaning}</p><Chance theme={theme} needed={needed} />
                      <p className="pl">{theme.in_plain_words}</p>
                      <div className="ac"><Link className="bt fst0" href={`/themes/${theme.id}`} prefetch={false}>Read the full story</Link><Link className="ln" href={`/signals?theme=${theme.id}`} prefetch={false}>See its signals</Link></div>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className={teaser ? "rgt asks" : "rgt"}>
              <div className="rd" id="rd" ref={disc}>
                {!opening.done && <div className="swl" aria-hidden="true" />}
                <div className="fld" aria-hidden="true" />
                <svg className="disc" viewBox="0 0 800 400" aria-hidden="true">
                  <circle cx="400" cy="200" r={EDGE} fill="#0C1117" fillOpacity=".9" /><circle cx="400" cy="200" r={EDGE} fill="#fff" fillOpacity=".05" stroke="#fff" strokeOpacity=".22" />
                  <circle cx="400" cy="200" r={RINGS[1]!.edge} fill="#fff" fillOpacity=".06" stroke="#fff" strokeOpacity=".28" strokeWidth="1.2" /><circle cx="400" cy="200" r={RINGS[0]!.edge} fill="#fff" fillOpacity=".1" stroke="#fff" strokeOpacity=".34" strokeWidth="1.2" />
                  {areas.map((a) => { const [p, q] = [edge((a.sort_order - 1) * 120, EDGE), edge(a.sort_order * 120, EDGE)]; return <path key={a.id} d={`M400 200L${p}A${EDGE} ${EDGE} 0 0 1 ${q}Z`} fill={COLOURS[a.id]} style={{ opacity: area === a.id ? 0.16 : 0.07 }} />; })}
                  {areas.map((a) => <path key={a.id} d={`M400 200L${edge((a.sort_order - 1) * 120, EDGE)}`} stroke="#fff" strokeOpacity=".28" strokeWidth="1.2" />)}
                  {RINGS.map((r, n) => <text key={r.name} x="391" y={[139, 103, 50][n]} textAnchor="end" className="zn">{r.name}</text>)}
                </svg>
                <svg className="nms" viewBox="0 0 800 400" aria-hidden="true">
                  {areas.map((a) => <AreaName key={a.id} number={a.sort_order} name={a.name} colour={COLOURS[a.id]} dim={area !== null && area !== a.id} />)}
                  {dots.map(({ theme: t, degrees, side, y }) => {
                    const o = outlookAt(t, month), p = point(degrees, distance(o?.percent ?? 50));
                    return <g key={t.id} style={{ opacity: !o?.enough ? 0 : faint(t, 0.15) === 1 ? 0.7 : 0.15 }}><path d={`M${p.x.toFixed(1)} ${p.y.toFixed(1)}L${side === "right" ? 608 : 192} ${y.toFixed(1)}h${side === "right" ? 12 : -12}`} fill="none" stroke={COLOURS[t.area_id]} strokeWidth={chosen === t.id ? 2.5 : 1} /></g>;
                  })}
                </svg>
                <div className="lbs">
                  {dots.map(({ theme: t, degrees, side, y, from }) => {
                    const o = outlookAt(t, month), p = point(degrees, distance(o?.percent ?? 50)), before = t.outlooks.some((x) => x.enough && x.month < month);
                    const change = o && o.month === month ? o.percent - o.before : 0, opacity = faint(t, 0.2) < 1 ? 0.2 : playing && lit.size > 0 && !lit.has(t.id) ? 0.45 : 1;
                    const pick = () => setChosen(t.id);
                    return [
                      <button key={t.id} type="button" className={`dt ${on && lit.has(t.id) ? "lit" : !on && !chosen && opening.done ? "inv" : ""}`} tabIndex={-1} aria-hidden="true" title={t.name} onClick={pick} style={{ left: `${(p.x / 8).toFixed(2)}%`, top: `${(p.y / 4).toFixed(2)}%`, visibility: o?.enough && !teaser ? "visible" : "hidden", opacity, zIndex: chosen === t.id ? 4 : 2 }}>
                        <i style={{ "--dx": `${from[0]}px`, "--dy": `${from[1]}px`, transitionDelay: `${from[2]}s`, background: COLOURS[t.area_id], boxShadow: chosen === t.id ? "0 0 0 3px #fff" : undefined } as CSSProperties} /></button>,
                      <button key={`${t.id} name`} type="button" className="lb" aria-pressed={chosen === t.id} onClick={pick} style={{ [side === "right" ? "left" : "right"]: "78.5%", textAlign: side === "right" ? "left" : "right", top: `${(y / 4).toFixed(2)}%`, opacity }}>
                        <strong style={{ textDecoration: chosen === t.id ? "underline" : "none" }}>{!o?.enough && <i style={{ borderColor: COLOURS[t.area_id] }} />}{t.short_name}</strong>
                        <b>{o?.enough ? `${o.percent}%${change > 0 ? ` ▲ ${change}` : change < 0 ? ` ▼ ${-change}` : before ? ", no change" : ""}` : "Too early to say"}</b></button>,
                    ];
                  })}
                </div>
              </div>
              <div className="tzr dk" aria-hidden={!teaser} style={{ opacity: teaser ? 1 : 0, pointerEvents: teaser ? "auto" : "none", visibility: teaser ? "visible" : "hidden" }}>
                <p className="mu">Coming up: {monthYear(now.month)}</p><p className="sf q">{teaser?.question}</p><p className="mu sm thx" style={{ marginTop: 8 }}>Theme it could move: {themes.find((t) => t.id === teaser?.theme_id)?.name}</p>
                <button type="button" className="bt" onClick={() => end(false)}>Back to today’s radar</button>
              </div>
              <div className="cnr ph"><button type="button" className="hwb" onClick={() => setHelping(true)}>How to read it</button></div>
            </div>
          </div>

          <section className={`plr dk ${on ? "" : "go "}${playing ? "run " : ""}${nothing(now) ? "shx " : ""}${stop % 2 ? "e1" : "e0"}`} id="tl" aria-label="Timeline">
            <div className="ctl"><button type="button" className="big" onClick={() => { if (playing) { setPlaying(false); setHeld(true); } else run(held ? stop : 0); }}><Icon size={24} d={playing ? "M6 4h4v16H6zM14 4h4v16h-4z" : "M7 4l13 8-13 8z"} /><span>{playing ? "Pause" : held ? "Continue" : done ? "Play again" : "Start the timeline"}</span></button></div>
            <div className="trk" id="trk" ref={track}>
              <div className="tri" style={{ "--n": stops.length } as CSSProperties}>
                <input type="range" min={0} max={last} step={1} value={stop} aria-label="Month" aria-valuetext={monthYear(now.month)} onChange={(e) => go(Number(e.target.value))}
                  style={{ "--f": `${(stop / Math.max(1, last)) * 100}%`, "--n": stops.length } as CSSProperties} />
                <div className="cols" style={{ gridTemplateColumns: `repeat(${stops.length}, minmax(0, 1fr))` }}>
                  {stops.map((s, i) => {
                    const here = stop === i, first = s.milestones[0], all = s.milestones.map((m) => m.name).join(", ") || s.signal?.name;
                    return (
                      <div key={s.key} className="col">
                        <button type="button" className="m" tabIndex={-1} aria-current={here || undefined} style={{ color: here ? "#5CC09B" : "#B4BCC8" }} onClick={() => go(i)}>{`${monthYear(s.month).slice(0, 3)} ${s.month.slice(0, 4)}`}</button>
                        <button type="button" className={`mb ${s.coming ? "tz" : nothing(s) ? "sa" : ""}`} tabIndex={-1} title={all} style={{ borderColor: here ? "#5CC09B" : s.coming ? "#7C8798" : "#3A475A" }} onClick={() => go(i)}>
                          {first && <Mark of={first} />}<span>{first?.name ?? s.signal?.name ?? "Update"}{s.milestones.length > 1 && ` +${s.milestones.length - 1}`}</span></button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="cap" aria-live={playing ? "off" : "polite"}>
              <div><p className="sf">{on ? monthYear(now.month) : "Today"}</p>
                <div className="ctl stpn"><button type="button" aria-label="Previous month" onClick={() => go(stop - 1)}><Icon size={18} d="M7 5h2.5v14H7zM19 5v14L10 12z" /></button><button type="button" aria-label="Next month" onClick={() => go(stop + 1)}><Icon size={18} d="M14.5 5H17v14h-2.5zM5 5l9 7-9 7z" /></button></div></div>
              {!on ? <p className="pr">Press Start to watch the year so far, and what we expect next.</p>
                : <div className="xs"><p><b>{now.coming ? "What we expect" : "What happened"}{!now.coming && now.signals > 0 && <Link href={`/signals?month=${now.month.slice(0, 7)}`} prefetch={false}>See {monthName(now.month)}’s {now.signals === 1 ? "signal" : `${now.signals} signals`}</Link>}</b>{now.milestones.length ? <><Told of={now.milestones} />{now.words && `Expected ${/^late/i.test(now.words) ? `late ${monthYear(now.month)}` : now.words}.`}</> : (now.signal ? `${now.signal.what.replace(/[.]$/, "")}.` : "The monthly update. No single event stood out.")}</p><p><b>On the radar</b>{words[0]}<small>{words[1]}</small></p></div>}
            </div>
            <i className="pgb" aria-hidden="true" />
          </section>
          <i className="cue" aria-hidden="true" />
          <div style={{ height: 14 }} />
        </div>
      </section>

      <Help title="How to read the radar" open={helping} close={() => setHelping(false)}>
        <section><h3>Each dot is a theme</h3><p>A theme is a big change that lasts longer than one month’s news. All dots are the same size.</p></section>
        <section><h3>Closer to the centre: more likely</h3><p>The chance is how likely we think our prediction is to come true.</p>
          {[["#4A5563", "Likely", "60% or more"], ["#27303B", "Uncertain", "40% to 59%"], ["#0F151C", "Unlikely", "below 40%"]].map(([c, name, what]) => <div key={name} className="k"><i style={{ background: c }} /><span><strong>{name}:</strong> {what}</span></div>)}</section>
        <section><h3>Colour shows the area</h3>{areas.map((a) => <div key={a.id} className="k"><i style={{ background: COLOURS[a.id] }} /><span><strong>{a.name}:</strong> {a.question}</span></div>)}</section>
        <section><h3>Where the chance comes from</h3><p>Each chance starts from a written first estimate. New evidence moves it once a month, and stronger proof moves it more. Out of ten predictions marked Likely, we expect at least six to come true. It is our estimate, not a fact.</p></section>
        <section><h3>Too early to say</h3><p>A theme needs five independent signals before we give it a chance. Until then it has a name beside the radar, but no dot.</p></section>
      </Help>
    </>
  );
}

const edge = (degrees: number, radius: number) => { const p = point(degrees, radius); return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`; };

/** The mark of the company an event belongs to. Without one, the event has its name alone. */
function Mark({ of }: { of: Milestone }) {
  const name = of.maker ?? Object.keys(LOGOS).find((n) => (of.state === "coming" ? of.name : of.what).startsWith(n));
  return name && Object.hasOwn(LOGOS, name) ? <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d={LOGOS[name]} /></svg> : null;
}

function Chance({ theme, needed }: { theme: Theme; needed: number }) {
  const o = theme.outlooks.at(-1);
  if (!o?.enough) return <p className="big">Too early to say<small>{o?.independent ?? 0} of {needed} signals needed</small></p>;
  const change = o.percent - o.before, first = theme.outlooks.filter((x) => x.enough).length < 2;
  return <p className="big">{ringOf(o)}<small>{o.percent}% chance{change ? `, ${change > 0 ? "up" : "down"} from ${o.before}%` : first ? " it comes true" : ", no change"}</small></p>;
}

/** The month's main events. One that is also a signal leads to it, where its source is. */
function Told({ of }: { of: Milestone[] }) {
  return <>{of.slice(0, 3).map((m) => <span key={m.id}>{m.item_id ? <Link href={`/signals?signal=${m.item_id}`} prefetch={false}>{m.what}</Link> : m.what} </span>)}{of.length > 3 && `And ${of.length - 3} more.`}</>;
}

/** What a stop did to the dots: one or two plain sentences, and a small note. */
function told({ themes, stops, month }: Data, index: number): [string, string] {
  const stop = stops[index]!;
  if (stop.coming) return ["The dots stay where they are today, because this has not happened yet.", ""];
  const list = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
  const touched = themes.filter((t) => stop.milestones.some((m) => m.theme_id === t.id));
  const first = themes.map((t) => t.starts_on).sort()[0]!;
  const moved = themes.flatMap((t) => { const o = t.outlooks.find((x) => x.month === stop.month); return o?.enough && o.percent !== o.before ? [`${t.short_name} moved from ${o.before}% to ${o.percent}%`] : []; });
  const seen = touched.filter((t) => outlookAt(t, stop.month)?.enough).map((t) => t.short_name);
  const unseen = touched.filter((t) => !seen.includes(t.short_name)).map((t) => t.short_name);
  const lights = [seen.length && `${list(seen)} ${seen.length > 1 ? "light" : "lights"} up.`, unseen.length && `${list(unseen)} ${unseen.length > 1 ? "have" : "has"} no dot${seen.length ? "" : " yet"}.`].filter(Boolean).join(" ");
  if (moved.length) return [`${lights} ${list(moved)}.`.trim(), ""];
  const day = fullDate(endOf(first)), year = stop.month.slice(0, 4);
  const why = stop.month <= first ? `No dot moves in ${year}: our first chances date from ${day.replace(` ${year}`, "")}.` : "No new evidence, so no dot moves.";
  return lights ? [lights, why] : [why, ""];
}
const endOf = (month: string) => { const d = new Date(`${month}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1, 0); return d.toISOString().slice(0, 10); };

function AreaName({ number, name, colour, dim }: { number: number; name: string; colour: string; dim: boolean }) {
  // Written round the edge. The one at the bottom runs left to right, a little further out.
  const d = [`M${edge(0, 179)}A179 179 0 0 1 ${edge(84, 179)}`, `M${edge(220, 193)}A193 193 0 0 0 ${edge(140, 193)}`, `M${edge(276, 179)}A179 179 0 0 1 ${edge(360, 179)}`][number - 1];
  return <><path id={`rn${number}`} d={d} fill="none" /><text className="an" fill={colour} style={{ opacity: dim ? 0.25 : 1 }}><textPath href={`#rn${number}`} startOffset="50%" textAnchor="middle">{name}</textPath></text></>;
}
