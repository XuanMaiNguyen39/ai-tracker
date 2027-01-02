"use client";
// The top of a theme's page: its chance, or how many signals it still needs, beside its place on the radar.
import Link from "next/link";
import { useState, type CSSProperties, type ReactNode } from "react";
import { ring } from "../lib/outlook.ts";
import { angle } from "../lib/radar.ts";
import { radius, spot, type ThemePage } from "../lib/themes.ts";
import { fullDate } from "../lib/words.ts";
import { Help } from "./help.tsx";
import { FirstMoment, useOpening } from "./motion.tsx";

const LIGHT: Record<string, string> = { people: "#EE9560", business: "#8FA2E6", technology: "#5CC09B" }, STRONG: Record<string, string> = { people: "#E87232", business: "#7086F2", technology: "#25A873" };
export type Other = { id: string; area: string; x: number; y: number };
type Props = { theme: Pick<ThemePage, "short_name" | "meaning" | "plain" | "area" | "place" | "chances" | "independent" | "needed" | "change">; use: string | null; areas: { id: string; name: string; sort_order: number }[]; /** The other themes that have a chance, as faint dots. */ others: Other[]; header: ReactNode; sky: ReactNode };

export function ThemeTop({ theme: t, use, areas, others, header, sky }: Props) {
  const opening = useOpening("theme-opening", [200, 1700, 2900]);
  const [helping, setHelping] = useState(false);
  const now = t.chances.at(-1), first = t.chances[0], missing = Math.max(0, t.needed - t.independent);
  const dot = spot(angle(t.area.sort_order, t.place), now ? radius(now.percent) : 252), from = spot(angle(t.area.sort_order, t.place), 460);
  const light = LIGHT[t.area.id], strong = STRONG[t.area.id]!;
  return (
    <>
      <section className={`op1 bn dk ${opening.names}`} suppressHydrationWarning>
        <FirstMoment of="theme-opening" />
        {sky}
        {header}
        <div className="w hg">
          <div>
            <Link className="bk" href="/radar" prefetch={false}>← Back to the radar</Link>
            <p className="ar" style={{ color: light }}><i style={{ background: strong }} />{t.area.name}</p><h1>{t.short_name}</h1><p className="in">{t.meaning}</p>
            {now ? <div className="ch rv r1"><b>{now.percent}%</b><span>{ring(now.percent / 100)}<small>the chance our prediction comes true</small></span>{use && <span className="wd nph" style={{ flex: "none" }}>{use}<small>how widely used today</small></span>}</div>
              : <div className="rv r1">
                <div className="five" role="img" aria-label={`${t.independent} of the ${t.needed} signals it needs`}>{Array.from({ length: t.needed }, (_, n) => <i key={n} className={n < t.independent ? "f" : ""} style={{ borderColor: strong, ...(n < t.independent && { background: strong }) }} />)}</div>
                <p className="te">Too early to say</p><p className="mu">It has {t.independent} of the {t.needed} independent signals it needs.</p>
              </div>}
            <p className="pl rv r2">{t.plain}</p>
            <div className="xs rv r2"><button type="button" className="skp" onClick={() => setHelping(true)}>{now ? "How we set this" : "Why no chance yet?"}</button> <button type="button" className="skp" onClick={opening.play}>Replay the opening</button></div>
          </div>
          <div><svg className="tr" viewBox="0 0 600 600" role="img" aria-label={now ? `${t.short_name} sits in the ${ring(now.percent / 100).toLowerCase()} ring of the radar` : `${t.short_name} has no dot on the radar yet`}>
            <circle cx="300" cy="300" r="250" fill="#0C1117" fillOpacity=".85" />
            {areas.map((a) => { const [p, q] = [spot((a.sort_order - 1) * 120, 250), spot(a.sort_order * 120, 250)]; return <path key={a.id} d={`M300 300L${p.x} ${p.y}A250 250 0 0 1 ${q.x} ${q.y}Z`} fill={STRONG[a.id]} fillOpacity={a.id === t.area.id ? 0.2 : 0.05} />; })}
            {[250, 169, 115].map((r) => <circle key={r} cx="300" cy="300" r={r} fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="1.5" />)}
            {([["Likely", 210], ["Uncertain", 156], ["Unlikely", 75]] as const).map(([name, y]) => <text key={name} x="300" y={y} textAnchor="middle" className="zn">{name}</text>)}
            <AreaName number={t.area.sort_order} name={t.area.name} tone={strong} />
            {others.map((o) => <circle key={o.id} cx={o.x} cy={o.y} r="8" fill={STRONG[o.area]} opacity=".32" />)}
            <g className="me" style={{ "--fx": `${(from.x - dot.x).toFixed(0)}px`, "--fy": `${(from.y - dot.y).toFixed(0)}px` } as CSSProperties}>
              {now ? <><circle cx={dot.x} cy={dot.y} r="34" fill={strong} opacity=".2" className="gl" /><circle cx={dot.x} cy={dot.y} r="17" fill={strong} stroke="#fff" strokeWidth="3" /></> : <circle cx={dot.x} cy={dot.y} r="17" fill="#0C1117" stroke={strong} strokeWidth="3" strokeDasharray="6 5" />}
            </g>
          </svg></div>
        </div>
        <button type="button" className="skp sko" onClick={opening.finish}>Skip the opening</button>
      </section>
      <Help title={now ? "How we set this" : "Why no chance yet?"} open={helping} close={() => setHelping(false)}>
        {now ? <>
          <section><h3>The chance</h3><p>{t.chances.length > 1 ? `We judged ${first!.percent}% on ${fullDate(first!.on)}, from the evidence we had then. Each new signal since has moved it up or down.` : `We judged ${now.percent}% on ${fullDate(now.on)}, from the evidence we had then. From the first monthly update, each new signal moves it up or down.`}</p></section>
          <section><h3>The range</h3><p>{now.low === now.high ? "The range arrives with the first new signals. It will show how far the chance could reasonably sit." : `${now.low}% to ${now.high}% is how far the chance could reasonably sit, given our evidence and how we weigh it. It is not a statistical margin of error.`}</p></section>
          <section><h3>The rings</h3><p>Likely is 60% or more. Uncertain is 40% to 59%. Unlikely is below 40%.</p></section>
        </> : <>
          <section><h3>Five signals first</h3><p>A theme needs five independent signals before we give it a chance. Two readings from the same survey count as one.{missing ? ` This one needs ${missing} more.` : ""}</p></section>
          <section><h3>What counts</h3><p>Only signals that tell us something about the prediction. An attack in the news may matter a lot and still not count here.</p></section>
        </>}
      </Help>
    </>
  );
}

/** The chosen area's name follows its edge. The bottom one is written the other way, so it is never upside down. */
function AreaName({ number, name, tone }: { number: number; name: string; tone: string }) {
  const under = number === 2, r = under ? 280 : 266;
  const [a, b] = [spot(number * 120 - (under ? 0 : 116), r), spot((number - (under ? 1 : 0)) * 120 - (under ? 0 : 4), r)];
  return <><path id="arc" d={`M${a.x} ${a.y}A${r} ${r} 0 0 ${under ? 0 : 1} ${b.x} ${b.y}`} fill="none" /><text className="an" fill={tone}><textPath href="#arc" startOffset="50%" textAnchor="middle">{name}</textPath></text></>;
}
