"use client";
// The top of the Radar page: the opening, the radar with its side panel, and the timeline.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { angle, CENTRE, distance, EDGE, names, outlookAt, point, ringOf, RINGS, type Radar as Data, type Theme } from "../lib/radar.ts";
import { fullDate, monthYear, shortMonth } from "../lib/words.ts";

const LINES = ["New technology arrives every day.", "Most of it is noise.", "We listen for the signals that matter."];
const WORDS_MS = 7800;
const OPENING_MS = 9800;
const STOP_MS = 5600;
const SEEN = "radar-opening";
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
type Scene = "words" | "radar" | "done";

export function Radar({ data, header }: { data: Data; header: ReactNode }) {
  const { areas, themes, stops, today, needed } = data;
  const [scene, setScene] = useState<Scene>("done");
  const [chosen, setChosen] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [area, setArea] = useState<string | null>(null);
  const [stop, setStop] = useState<number | null>(null); // nothing is chosen until the visitor presses Start
  const [playing, setPlaying] = useState(false);
  const timers = useRef<number[]>([]);
  const help = useRef<HTMLDialogElement>(null);
  const track = useRef<HTMLDivElement>(null);

  const finish = () => { timers.current.forEach(clearTimeout); timers.current = []; setScene("done"); };
  const open = () => {
    finish();
    setPlaying(false);
    if (calm()) return;
    setScene("words");
    timers.current = [window.setTimeout(() => setScene("radar"), WORDS_MS), window.setTimeout(finish, OPENING_MS)];
  };
  useBeforePaint(() => {
    let seen = true;
    try { seen = sessionStorage.getItem(SEEN) === "1"; sessionStorage.setItem(SEEN, "1"); } catch { /* storage is off, so the page simply starts finished */ }
    if (!seen) open();
    return () => timers.current.forEach(clearTimeout);
  }, []);
  useEffect(() => {
    if (scene === "done") return;
    const moved = () => { if (scrollY > 60) finish(); };
    addEventListener("scroll", moved, { passive: true });
    return () => removeEventListener("scroll", moved);
  }, [scene]);

  // Each stop holds long enough to read, then the next one follows. It ends on today.
  useEffect(() => {
    if (!playing || stop === null) return;
    const next = setTimeout(() => { if (stop < stops.length - 1) setStop(stop + 1); else { setPlaying(false); setStop(today); } }, STOP_MS);
    return () => clearTimeout(next);
  }, [playing, stop, stops.length, today]);
  useEffect(() => {
    const box = track.current;
    if (box && stop !== null) box.scrollTo({ left: ((stop + 0.5) * box.scrollWidth) / stops.length - box.clientWidth / 2, behavior: calm() ? "auto" : "smooth" });
  }, [stop, stops.length]);

  const now = stops[stop ?? today]!;
  const month = now.coming ? data.month : now.month;
  const lit = new Set(stop === null || now.coming ? [] : now.milestones.map((m) => m.theme_id));
  const colour = (id: string) => `var(--${id})`;
  const order = Object.fromEntries(areas.map((a) => [a.id, a.sort_order]));
  const latest = (t: Theme) => t.outlooks.at(-1);
  const dots = useMemo(() => names(themes.map((theme) => ({ theme, degrees: angle(order[theme.area_id]!, theme.place) }))), [themes]);
  const theme = themes.find((t) => t.id === chosen);
  const teaser = stop !== null && now.coming ? now.milestones[0] : undefined;
  const go = (to: number) => { setPlaying(false); setStop(Math.max(0, Math.min(stops.length - 1, to))); };
  const choose = (id: string | null) => { setChosen(id); setMore(false); };
  const started = stop !== null;

  return (
    <section className="op" data-scene={scene} data-playing={playing || undefined}>
      <Stars />
      <div className="says" aria-hidden="true">{scene === "words" && LINES.map((line) => <p key={line} className="sf">{line}</p>)}</div>
      {header}
      <div className="w first">
        <div className="bar1">
          <p className="intro">Big tech changes, and how likely they are</p>
          <button type="button" className="pill white" onClick={() => help.current?.showModal()}>How to read it</button>
          <button type="button" className="pill skipper" onClick={() => (scene === "done" ? open() : finish())}>{scene === "done" ? "Replay the opening" : "Skip the opening"}</button>
          <div className="areas" role="group" aria-label="Show one area">
            <button type="button" className="pill" aria-pressed={!area} onClick={() => setArea(null)}>All themes</button>
            {areas.map((a) => <button key={a.id} type="button" className="pill" aria-pressed={area === a.id} title={a.question} onClick={() => { setArea(a.id); if (theme && theme.area_id !== a.id) choose(null); }}><i style={{ background: colour(a.id) }} />{a.name}</button>)}
          </div>
        </div>

        <div className="hero">
          <div className="side1">
            <label className="pick"><span className="sr">Choose a theme</span>
              <select value={chosen ?? ""} onChange={(e) => choose(e.target.value || null)}>
                <option value="">Pick a dot, or choose a theme</option>
                {areas.map((a) => <optgroup key={a.id} label={a.name}>{themes.filter((t) => t.area_id === a.id).map((t) => <option key={t.id} value={t.id}>{t.short_name}</option>)}</optgroup>)}
              </select>
            </label>
            <div className="panel" aria-live="polite">
              {!theme ? (
                <div className="invite"><h2>Pick a dot</h2><p>Each dot is a big change in technology. Click one to see how likely it is, and why.</p></div>
              ) : (
                <>
                  <button type="button" className="pill close" onClick={() => choose(null)}>Close</button>
                  <p className="tag"><i style={{ background: colour(theme.area_id) }} />{areas.find((a) => a.id === theme.area_id)!.name}</p>
                  <h2>{theme.short_name}</h2>
                  <Chance theme={theme} needed={needed} />
                  {more ? (
                    <div className="more">
                      <p>{theme.meaning}</p>
                      <p><strong>Our exact prediction:</strong> {theme.wording}</p>
                      <p><strong>What decides it:</strong> {theme.decided_by}.</p>
                      {latest(theme)?.enough && latest(theme)!.low !== latest(theme)!.high && <p><strong>Likely range:</strong> {latest(theme)!.low}% to {latest(theme)!.high}%, if our weights are a little wrong or a signal is.</p>}
                    </div>
                  ) : <p>{theme.in_plain_words}</p>}
                  <button type="button" className="under" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Show less" : "How is this decided?"}</button>
                </>
              )}
            </div>
          </div>

          <div className="dish">
            <div className="disc">
              <svg viewBox="0 0 800 400" aria-hidden="true">
                <g className="rings">
                  {[...RINGS].reverse().map((r) => <circle key={r.name} cx={CENTRE.x} cy={CENTRE.y} r={r.edge} className={r.name} />)}
                  {areas.map((a) => { const p = point((a.sort_order - 1) * 120, EDGE); return <path key={a.id} d={`M${CENTRE.x} ${CENTRE.y}L${p.x} ${p.y}`} className="spoke" />; })}
                </g>
                <g className="outer">
                  {areas.map((a) => <AreaName key={a.id} number={a.sort_order} name={a.name} colour={colour(a.id)} dim={area !== null && area !== a.id} />)}
                  {dots.map(({ theme: t, degrees, side, y }) => {
                    const o = outlookAt(t, month);
                    if (!o?.enough) return null;
                    const p = point(degrees, distance(o.percent));
                    return <path key={t.id} d={`M${p.x} ${p.y}L${side === "right" ? 608 : 192} ${y}h${side === "right" ? 12 : -12}`} stroke={colour(t.area_id)} strokeWidth={chosen === t.id ? 2.5 : 1} opacity={area && area !== t.area_id ? 0.15 : 0.7} fill="none" />;
                  })}
                </g>
              </svg>
              {RINGS.map((r) => <span key={r.name} className="ringname" aria-hidden="true" style={{ top: `${(CENTRE.y - r.edge) / 4}%` }}>{r.name}</span>)}
              {dots.map(({ theme: t, degrees }, n) => {
                const o = outlookAt(t, month);
                if (!o?.enough) return null;
                const p = point(degrees, distance(o.percent));
                const far = point((n * 137) % 360, 330);
                return (
                  <button key={t.id} type="button" className="spot" tabIndex={-1} aria-hidden="true" title={t.name} data-lit={lit.has(t.id) || undefined} data-chosen={chosen === t.id || undefined} onClick={() => choose(t.id)}
                    style={{ left: `${p.x / 8}%`, top: `${p.y / 4}%`, opacity: area && area !== t.area_id ? 0.2 : playing && lit.size > 0 && !lit.has(t.id) ? 0.45 : 1 }}>
                    <i style={{ background: colour(t.area_id), "--dx": `${(far.x - p.x).toFixed(0)}px`, "--dy": `${(far.y - p.y).toFixed(0)}px` } as React.CSSProperties} />
                  </button>
                );
              })}
              {dots.map(({ theme: t, side, y }) => {
                const o = outlookAt(t, month);
                const change = o && o.month === month ? o.percent - o.before : 0;
                return (
                  <button key={t.id} type="button" className="name" aria-pressed={chosen === t.id} onClick={() => choose(t.id)} style={{ [side === "right" ? "left" : "right"]: "78.5%", textAlign: side === "right" ? "left" : "right", top: `${y / 4}%`, opacity: area && area !== t.area_id ? 0.35 : 1 }}>
                    <strong className="sf">{!o?.enough && <i style={{ borderColor: colour(t.area_id) }} />}{t.short_name}</strong>
                    <span>{o?.enough ? `${o.percent}%${change > 0 ? ` ▲ ${change}` : change < 0 ? ` ▼ ${-change}` : ""}` : "Too early to say"}</span>
                  </button>
                );
              })}
              {teaser && (
                <div className="teaser">
                  <p>Coming up: {now.words ?? monthYear(now.month)}</p>
                  <p className="sf q">{teaser.question}</p>
                  <p>Theme it could move: {themes.find((t) => t.id === teaser.theme_id)?.name}</p>
                  <button type="button" className="pill white" onClick={() => go(today)}>Back to today’s radar</button>
                </div>
              )}
            </div>
          </div>
        </div>

        <section className="line" aria-label="Timeline">
          <button type="button" className="start" onClick={() => { if (playing) setPlaying(false); else { if (stop === null || (stop === today && !playing)) setStop(0); setPlaying(true); } }}>
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24"><path d={playing ? "M6 4h4v16H6zM14 4h4v16h-4z" : "M7 4l13 8-13 8z"} fill="currentColor" /></svg>
            {playing ? "Pause" : !started ? "Start the timeline" : stop === today ? "Play again" : "Continue"}
          </button>
          <div className="track" ref={track}>
            <div style={{ minWidth: stops.length * 92 }}>
              <input type="range" min={0} max={stops.length - 1} value={stop ?? today} aria-label="Month" aria-valuetext={now.words ?? monthYear(now.month)} onChange={(e) => go(Number(e.target.value))}
                style={{ width: `calc(${100 - 100 / stops.length}% + 28px)`, marginLeft: `calc(${50 / stops.length}% - 14px)` }} />
              <div className="stops" style={{ gridTemplateColumns: `repeat(${stops.length}, minmax(0, 1fr))` }}>
                {stops.map((s, i) => (
                  <button key={s.key} type="button" tabIndex={-1} aria-current={stop === i || undefined} data-coming={s.coming || undefined} onClick={() => go(i)}>
                    <span>{s.words ?? `${shortMonth(s.month)} ${s.month.slice(0, 4)}`}</span>
                    <b title={s.milestones.map((m) => m.name).join(", ") || undefined}>{s.milestones[0]?.name ?? "Update"}{s.milestones.length > 1 && ` +${s.milestones.length - 1}`}</b>
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="story" aria-live={playing ? "off" : "polite"}>
            <div><p className="sf when">{started ? now.words ?? monthYear(now.month) : "Today"}</p>
              <span className="steps"><button type="button" aria-label="Previous month" onClick={() => go((stop ?? today) - 1)}>◀</button><button type="button" aria-label="Next month" onClick={() => go((stop ?? today) + 1)}>▶</button></span></div>
            {!started ? <p className="sf when">Press Start to watch the year so far, and what we expect next.</p> : (
              <div className="tells" key={now.key}>
                <p><b>{now.coming ? "What we expect" : "What happened"}</b>{now.milestones.map((m) => m.what).join(" ") || "The monthly update. No single event stood out."}</p>
                <p><b>On the radar</b>{onRadar(data, stop!)}</p>
              </div>
            )}
          </div>
          {playing && <i className="progress" key={now.key} aria-hidden="true" />}
        </section>
        <p className="changing">Themes join and leave as the evidence changes.</p>
      </div>

      <dialog ref={help} className="help" aria-labelledby="help" onClick={(e) => { if (e.target === help.current) help.current.close(); }}>
        <div>
          <div className="spread"><h2 id="help">How to read the radar</h2><button type="button" className="pill dark" onClick={() => help.current?.close()}>Close</button></div>
          <div className="c2">
            <section><h3>Each dot is a theme</h3><p>A theme is a big change that lasts longer than one month’s news. All dots are the same size.</p></section>
            <section><h3>Closer to the centre: more likely</h3><p>The chance is how likely we think our prediction is to come true.</p><ul><li><strong>Likely:</strong> 60% or more</li><li><strong>Uncertain:</strong> 40% to 59%</li><li><strong>Unlikely:</strong> below 40%</li></ul></section>
            <section><h3>Colour shows the area</h3><ul>{areas.map((a) => <li key={a.id} className="tag"><i style={{ background: colour(a.id) }} /><span><strong>{a.name}:</strong> {a.question}</span></li>)}</ul></section>
            <section><h3>Where the chance comes from</h3><p>Each chance starts from a written first estimate. New evidence moves it once a month, and stronger proof moves it more. It is our estimate, not a fact.</p></section>
            <section><h3>Too early to say</h3><p>A theme needs five independent signals before we give it a chance. Until then it has a name beside the radar, but no dot.</p></section>
          </div>
        </div>
      </dialog>
    </section>
  );
}

function Chance({ theme, needed }: { theme: Theme; needed: number }) {
  const o = theme.outlooks.at(-1);
  if (!o?.enough) return <p className="chance sf">Too early to say <small>{o?.independent ?? 0} of {needed} signals needed</small></p>;
  const change = o.percent - o.before;
  return <p className="chance sf">{ringOf(o)} <small>{o.percent}% chance{change ? `, ${change > 0 ? "up" : "down"} from ${o.before}%` : theme.outlooks.length > 1 ? ", no change this month" : " it comes true"}</small></p>;
}

/** What a stop did to the dots, in one or two plain sentences. */
function onRadar({ themes, stops, month }: Data, index: number): string {
  const stop = stops[index]!;
  if (stop.coming) return "The dots stay where they are today, because this has not happened yet.";
  const list = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
  const touched = themes.filter((t) => stop.milestones.some((m) => m.theme_id === t.id));
  const first = themes.map((t) => t.starts_on).sort()[0]!;
  const moved = themes.flatMap((t) => { const o = t.outlooks.find((x) => x.month === stop.month); return o?.enough && o.percent !== o.before ? [`${t.short_name} moved from ${o.before}% to ${o.percent}%`] : []; });
  const seen = touched.filter((t) => outlookAt(t, stop.coming ? month : stop.month)?.enough).map((t) => t.short_name);
  const unseen = touched.filter((t) => !seen.includes(t.short_name)).map((t) => t.short_name);
  const lights = `${seen.length ? `${list(seen)} ${seen.length > 1 ? "light" : "lights"} up. ` : ""}${unseen.length ? `${list(unseen)} ${unseen.length > 1 ? "have" : "has"} no dot yet. ` : ""}`;
  if (moved.length) return `${lights}${list(moved)}.`;
  return lights + (stop.month <= first ? `No dot moves: we first gave chances on ${fullDate(endOf(first))}.` : "No new evidence, so no dot moves.");
}
const endOf = (month: string) => { const d = new Date(`${month}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1, 0); return d.toISOString().slice(0, 10); };

function AreaName({ number, name, colour, dim }: { number: number; name: string; colour: string; dim: boolean }) {
  const [from, to] = [(number - 1) * 120 + 5, number * 120 - 5];
  const under = number === 2; // written left to right along the bottom
  const r = under ? EDGE + 27 : EDGE + 13;
  const [a, b] = under ? [point(to, r), point(from, r)] : [point(from, r), point(to, r)];
  return <><path id={`area-${number}`} d={`M${a.x} ${a.y}A${r} ${r} 0 0 ${under ? 0 : 1} ${b.x} ${b.y}`} fill="none" /><text className="areaname" fill={colour} opacity={dim ? 0.25 : 1}><textPath href={`#area-${number}`} startOffset="50%" textAnchor="middle">{name}</textPath></text></>;
}

/** A quiet night sky. The places come from a fixed sum, so the server and the browser draw the same one. */
function Stars() {
  const at = (n: number, k: number) => (((Math.sin(n * k) * 43758.5453) % 1) + 1) % 1;
  return <svg className="stars" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">{Array.from({ length: 150 }, (_, n) => <circle key={n} cx={Math.round(at(n + 1, 12.9898) * 1600)} cy={Math.round(at(n + 1, 78.233) * 900)} r={n % 9 ? 0.7 : 1.3} opacity={n % 9 ? 0.4 : 0.7} />)}</svg>;
}
