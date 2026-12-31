"use client";
// The top of a theme's page: its chance, or how many signals it still needs, beside its place on the radar.
import Link from "next/link";
import { useRef, type ReactNode } from "react";
import { angle } from "../lib/radar.ts";
import { radius, spot, type ThemePage } from "../lib/themes.ts";
import { ring } from "../lib/outlook.ts";
import { fullDate } from "../lib/words.ts";
import { useOpening } from "./motion.tsx";

const OPENING = [200, 1700, 2900];
type Props = { theme: Pick<ThemePage, "short_name" | "meaning" | "plain" | "area" | "place" | "chances" | "independent" | "needed" | "change">; use: string; areas: { id: string; name: string; sort_order: number }[]; header: ReactNode };

export function ThemeTop({ theme: t, use, areas, header }: Props) {
  const opening = useOpening("theme-opening", OPENING);
  const help = useRef<HTMLDialogElement>(null);
  const now = t.chances.at(-1);
  const first = t.chances[0];
  const missing = Math.max(0, t.needed - t.independent);
  const dot = spot(angle(t.area.sort_order, t.place), now ? radius(now.percent) : 252);
  const from = spot(angle(t.area.sort_order, t.place), 460);
  return (
    <section className="first-view" data-step={opening.step} data-done={opening.done || undefined}>
      {header}
      <div className="w halves">
        <div>
          <Link className="back" href="/radar" prefetch={false}>← Back to the radar</Link>
          <p className="area" style={{ color: `var(--${t.area.id})` }}><i />{t.area.name}</p>
          <h1>{t.short_name}</h1>
          <p className="meaning">{t.meaning}</p>
          {now ? (
            <div className="chance second"><b>{now.percent}%</b><span>{ring(now.percent / 100)}<small>the chance our prediction comes true</small></span><span className="use">{use}<small>how widely used today</small></span></div>
          ) : (
            <div className="early second">
              <div className="five" role="img" aria-label={`${t.independent} of the ${t.needed} signals it needs`}>{Array.from({ length: t.needed }, (_, n) => <i key={n} data-full={n < t.independent || undefined} />)}</div>
              <p className="sf too">Too early to say</p><p>It has {t.independent} of the {t.needed} independent signals it needs.</p>
            </div>
          )}
          <p className="plain sf third">{t.plain}</p>
          <div className="buttons third"><button type="button" className="pill" onClick={() => help.current?.showModal()}>{now ? "How we set this" : "Why no chance yet?"}</button><button type="button" className="pill" onClick={opening.play}>Replay the opening</button></div>
        </div>
        <div className="dish"><svg viewBox="0 0 600 600" role="img" aria-label={now ? `${t.short_name} sits in the ${ring(now.percent / 100).toLowerCase()} ring of the radar` : `${t.short_name} has no dot on the radar yet`}>
          <circle cx="300" cy="300" r="250" fill="#0c1117" fillOpacity=".85" />
          {areas.map((a) => { const [p, q] = [spot((a.sort_order - 1) * 120, 250), spot(a.sort_order * 120, 250)]; return <path key={a.id} d={`M300 300L${p.x} ${p.y}A250 250 0 0 1 ${q.x} ${q.y}Z`} fill={`var(--${a.id})`} fillOpacity={a.id === t.area.id ? 0.2 : 0.05} />; })}
          {[250, 169, 115].map((r) => <circle key={r} cx="300" cy="300" r={r} className="ring" />)}
          <text x="300" y="210" className="zone">Likely</text><text x="300" y="156" className="zone">Uncertain</text><text x="300" y="75" className="zone">Unlikely</text>
          <AreaName number={t.area.sort_order} name={t.area.name} />
          <g className="flies" style={{ "--dx": `${(from.x - dot.x).toFixed(0)}px`, "--dy": `${(from.y - dot.y).toFixed(0)}px`, color: `var(--${t.area.id})` } as React.CSSProperties}>
            {now ? <><circle cx={dot.x} cy={dot.y} r="34" className="glow" /><circle cx={dot.x} cy={dot.y} r="17" fill="currentColor" stroke="#fff" strokeWidth="3" /></> : <circle cx={dot.x} cy={dot.y} r="17" fill="#0c1117" stroke="currentColor" strokeWidth="3" strokeDasharray="6 5" />}
          </g>
        </svg></div>
      </div>
      {!opening.done && <button type="button" className="pill skip-opening" onClick={opening.finish}>Skip the opening</button>}
      <dialog ref={help} className="help" aria-labelledby="how" onClick={(e) => { if (e.target === help.current) help.current.close(); }}><div>
        <div className="spread"><h2 id="how">{now ? "How we set this" : "Why no chance yet?"}</h2><button type="button" className="pill dark" onClick={() => help.current?.close()}>Close</button></div>
        <div className="c2">{now ? <>
          <section><h3>The chance</h3><p>{t.chances.length > 1 ? `We judged ${first!.percent}% on ${fullDate(first!.on)}, from the evidence we had then. Each new signal since has moved it up or down.` : `We judged ${now.percent}% on ${fullDate(now.on)}, from the evidence we had then. From the first monthly update, each new signal moves it up or down.`}</p></section>
          <section><h3>The range</h3><p>{now.low === now.high ? "The range arrives with the first new signals. It will show how far the chance could reasonably sit." : `${now.low}% to ${now.high}% is how far the chance could reasonably sit, given our evidence and how we weigh it. It is not a statistical margin of error.`}</p></section>
          <section><h3>The rings</h3><p>Likely is 60% or more. Uncertain is 40% to 59%. Unlikely is below 40%.</p></section>
        </> : <>
          <section><h3>Five signals first</h3><p>A theme needs five independent signals before we give it a chance. Two readings from the same survey count as one.{missing ? ` This one needs ${missing} more.` : ""}</p></section>
          <section><h3>What counts</h3><p>Only signals that tell us something about the prediction. An attack in the news may matter a lot and still not count here.</p></section>
        </>}</div>
      </div></dialog>
    </section>
  );
}

/** The chosen area's name follows its edge. The bottom one is written the other way, so it is never upside down. */
function AreaName({ number, name }: { number: number; name: string }) {
  const under = number === 2, r = under ? 280 : 266;
  const [a, b] = [spot(number * 120 - (under ? 0 : 116), r), spot((number - (under ? 1 : 0)) * 120 - (under ? 0 : 4), r)];
  return <><path id="arc" d={`M${a.x} ${a.y}A${r} ${r} 0 0 ${under ? 0 : 1} ${b.x} ${b.y}`} fill="none" /><text className="area-name" fill={`var(--${["people", "business", "technology"][number - 1]})`}><textPath href="#arc" startOffset="50%" textAnchor="middle">{name}</textPath></text></>;
}
