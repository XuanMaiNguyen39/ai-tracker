"use client";
// The top of a theme's page: its name and meaning, beside its place on the radar. The prediction and its chance come once, further down.
import Link from "next/link";
import { type CSSProperties, type ReactNode } from "react";
import { ring } from "../lib/outlook.ts";
import { angle } from "../lib/radar.ts";
import { radius, spot, type ThemePage } from "../lib/themes.ts";
import { FirstMoment, useOpening } from "./motion.tsx";

const LIGHT: Record<string, string> = { people: "#EE9560", business: "#8FA2E6", technology: "#5CC09B" }, STRONG: Record<string, string> = { people: "#E87232", business: "#7086F2", technology: "#25A873" };
export type Other = { id: string; area: string; x: number; y: number };
type Props = { theme: Pick<ThemePage, "short_name" | "meaning" | "area" | "place" | "chances">; areas: { id: string; name: string; sort_order: number }[]; /** The other themes that have a chance, as faint dots. */ others: Other[]; header: ReactNode; sky: ReactNode };

export function ThemeTop({ theme: t, areas, others, header, sky }: Props) {
  const opening = useOpening("theme-opening", [200, 1700, 2900]);
  const now = t.chances.at(-1);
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
            <p className="ar" style={{ color: light }}><i style={{ background: strong }} />{t.area.name}</p><h1>{t.short_name}</h1><p className="pl rv r1">{t.meaning}</p>
            <div className="xs rv r2"><button type="button" className="skp" onClick={opening.play}>Replay the opening</button></div>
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
    </>
  );
}

/** The chosen area's name follows its edge. The bottom one is written the other way, so it is never upside down. */
function AreaName({ number, name, tone }: { number: number; name: string; tone: string }) {
  const under = number === 2, r = under ? 280 : 266;
  const [a, b] = [spot(number * 120 - (under ? 0 : 116), r), spot((number - (under ? 1 : 0)) * 120 - (under ? 0 : 4), r)];
  return <><path id="arc" d={`M${a.x} ${a.y}A${r} ${r} 0 0 ${under ? 0 : 1} ${b.x} ${b.y}`} fill="none" /><text className="an" fill={tone}><textPath href="#arc" startOffset="50%" textAnchor="middle">{name}</textPath></text></>;
}
