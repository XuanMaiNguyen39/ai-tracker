"use client";
// The chart on the Skills page: one path at a time, from a human skill to a theme to a technical skill.
import { useEffect, useLayoutEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { pathsThrough, skillPaths, type Path, type Pick, type SkillPage } from "../lib/skills.ts";
import { Clouds } from "./clouds.tsx";
import { FirstMoment, calm, isStill, STILL, useOpening } from "./motion.tsx";

/** How long each part of a path takes: the human skill, its line, the theme, its line, then the whole path rests. */
const PACE = [700, 1050, 650, 1050, 1900];
const WHOLE = 4;
const GOLD = "#FFD98A";
const TONE: Record<string, string> = { people: "#EE9560", business: "#8FA2E6", technology: "#5CC09B" };
/** The five lights inside the person, one for each human skill: where they sit in the figure, and where their line starts in the chart. */
const LIGHTS = [[168, 62, 200, -121], [112, 60, 136, -123], [150, 104, 179, -73], [82, 104, 101, -73], [116, 142, 140, -30]] as const;
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

type Props = Omit<SkillPage, "rows" | "certifications"> & { header: ReactNode; sky: ReactNode; /** The person, as dots. */ person: string };

export function SkillChart({ human, themes, technical: unsorted, links, header, sky, person }: Props) {
  // Each technical skill sits level with its first theme, and the paths play from the top theme down, so few lines cross
  const lane = (id: string | null | undefined) => { const i = themes.findIndex((t) => t.id === id); return i < 0 ? themes.length : i; };
  const technical = useMemo(() => [...unsorted].sort((a, b) => Math.min(...a.themes.map(lane), 99) - Math.min(...b.themes.map(lane), 99)), [unsorted]);
  const opening = useOpening("skills-opening", [200, 2800, 4300, 4900, 5500, 6200]);
  const [playable, every] = useMemo(() => [skillPaths({ human, technical, links }).sort((a, b) => lane(a.theme) - lane(b.theme)), skillPaths({ human, technical, links }, true)], [human, technical, links]);
  const [pick, setPick] = useState<Pick | null>(null);
  const [n, setN] = useState(0);
  const [part, setPart] = useState(WHOLE);
  const [playing, setPlaying] = useState(true);
  const [fit, setFit] = useState({ zoom: 1, row: 38 });
  const pathsFor = (p: Pick | null) => (p ? pathsThrough(every, p) : playable);
  const paths = pathsFor(pick), now: Path = paths[n % paths.length]!;
  const last = !now.human || !now.theme ? 0 : now.skill ? WHOLE : 2;
  const lanes = themes.length;

  // The chart is drawn for one width, then sized to fill the screen it is on
  useBeforePaint(() => {
    const size = () => {
      const high = innerHeight > 1400 ? 900 : innerHeight, zoom = Math.min(1.12, Math.min(innerWidth - 64, 1296) / 1216), gap = Math.max(12, Math.min(40, (high - 560) * 0.12));
      setFit({ zoom, row: Math.max(31, Math.min(50, (high - (high < 760 ? 158 : 186) - 60 * zoom - gap * (4 + 0.5 * zoom)) / zoom / lanes)) });
    };
    size(); addEventListener("resize", size);
    return () => removeEventListener("resize", size);
  }, [lanes]);
  useEffect(() => {
    if (calm() || isStill()) setPlaying(false);
    const changed = () => { if (isStill()) { setPlaying(false); setPart(WHOLE); } };
    addEventListener(STILL, changed);
    return () => removeEventListener(STILL, changed);
  }, []);
  const go = (to: number, through: Pick | null = pick) => { setPick(through); setN(to); setPart(calm() ? WHOLE : 0); };
  useEffect(() => { if (opening.done && !isStill()) go(0); }, [opening.done]);
  useEffect(() => {
    if (!opening.done || calm()) return;
    let timer = 0;
    const wait = (ms: number) => {
      timer = window.setTimeout(() => {
        if (part < last) setPart(part + 1);
        else if (playing && !document.hidden) { setN((n + 1) % paths.length); setPart(0); }
        else if (playing) wait(1900);
      }, ms);
    };
    if (part < last || playing) wait(part >= last ? PACE[WHOLE]! : PACE[part]!);
    return () => clearTimeout(timer);
  }, [opening.done, part, n, playing, pick, last, paths.length]);

  const step = (by: number) => {
    opening.finish(); setPlaying(false);
    if (paths.length > 1) return go((n + by + paths.length) % paths.length);
    const at = playable.findIndex((p) => p.human === now.human && p.theme === now.theme && p.skill === now.skill);
    go((at + by + playable.length) % playable.length, null);
  };
  const choose = (kind: Pick["kind"], id: string | number) => { opening.finish(); setPlaying(false); go(0, pick?.kind === kind && pick.id === id ? null : { kind, id }); };
  const toggle = () => { if (playing) { setPlaying(false); setPart(WHOLE); } else { setPlaying(true); go((n + 1) % paths.length); } };

  const ready = opening.done;
  const at = { human: (id: string) => (human.findIndex((h) => h.id === id) + 0.5) / human.length, theme: (id: string) => (themes.findIndex((t) => t.id === id) + 0.5) / lanes, skill: (id: number) => (technical.findIndex((s) => s.id === id) + 0.5) / technical.length };
  const lit = { human: (id: string) => ready && now.human === id, theme: (id: string) => ready && now.theme === id && (part >= 2 || !now.human), skill: (id: number) => ready && now.skill === id && (part >= 4 || !now.human) };
  const has = (kind: Pick["kind"], id: string | number) => !pick || paths.some((p) => p[kind] === id);
  const line = (key: string, on: boolean, related: boolean, tone: string, x1: number, y1: number, x2: number, y2: number) => {
    const half = (x1 + x2) / 2, d = `M${x1} ${y1}C${half} ${y1} ${half} ${y2} ${x2} ${y2}`;
    return <g key={key} className={`lk ${on ? "on" : ""} ${pick && related ? "rel" : ""}`}><path className="b" d={d} /><path className="h" d={d} pathLength="1" stroke={tone} /><path className="l" d={d} pathLength="1" stroke={tone} /></g>;
  };
  const high = fit.row * lanes, toneOf = (id: string) => TONE[themes.find((t) => t.id === id)?.area_id ?? ""] ?? "#7C8798";
  const pairs = [...new Map(links.map((l) => [`${l.human_skill_id} ${l.theme_id}`, l])).values()];

  const who = human.find((h) => h.id === now.human), theme = themes.find((t) => t.id === now.theme), skill = technical.find((s) => s.id === now.skill);
  const says = !ready ? "" : !who ? `No signal links to ${theme?.short_name ?? skill?.name} this month.`
    : !theme ? `${who.name} helps in any job. No signal stresses it yet, so it has no path.`
    : `${who.name} helps with ${theme.short_name}${skill ? `, which calls for: ${skill.name}.` : ". We have no technical skill for this theme yet."}`;

  const controls = (
    <div className="pb">
      <button type="button" className="nxb" onClick={() => step(1)}>Next path <span aria-hidden="true">→</span></button>
      <button type="button" className="skp" onClick={() => step(-1)}>Back</button>
      <button type="button" className="skp" onClick={toggle}>{playing ? "Pause paths" : "Play all"}</button>
      <div className="pbt" aria-live={playing ? "off" : "polite"}><b>Path {(n % paths.length) + 1} of {paths.length}{pick && <> <button type="button" className="ln" onClick={() => go(0, null)}>Show every path</button></>}</b><p>{says}</p></div>
    </div>
  );
  const figure = (
    <div className="per"><svg className="pp" viewBox="0 0 230 336" aria-hidden="true">
      <g className="pt" fill="#F3F1E8" dangerouslySetInnerHTML={{ __html: person }} />
      {human.slice(0, 5).map((h, i) => <circle key={h.id} className={`str ${lit.human(h.id) ? "on" : ""}`} cx={LIGHTS[i]![0]} cy={LIGHTS[i]![1]} r="4" />)}
    </svg></div>
  );
  const node = (kind: Pick["kind"], id: string | number, name: string, on: boolean, top: number, tone?: string) => (
    <button key={id} type="button" className={`nn n${["human", "theme", "skill"].indexOf(kind)} ${on ? "on" : has(kind, id) ? "" : "dm"}`} aria-pressed={pick?.kind === kind && pick.id === id}
      style={{ top: `${(top * 100).toFixed(2)}%`, ...(tone && { borderColor: tone, "--c": tone }) } as CSSProperties} onClick={() => choose(kind, id)}>{name}</button>
  );
  const on = (yes: unknown) => (ready && yes ? "on" : "");

  return (
    <>
      <section className={`op1 sk1 bn dk ${opening.names}`} suppressHydrationWarning>
        <FirstMoment of="skills-opening" />
        {sky}
        {header}
        <div className="w">
          <div className="tp"><div><h1 className="h1">Skills</h1><p className="in">What to learn next, and why</p></div>{controls}</div>
          <div className="mz" style={{ zoom: fit.zoom, "--rh": `${fit.row}px` } as CSSProperties}>
            <div className="cl">
              <div className="c1" style={{ left: 268 }}><b>Human skills</b><small className="evy">For everyone, in any job</small></div>
              <div className="c2" style={{ left: 586 }}><b>Themes</b><small>The big changes we follow</small></div>
              <div className="c3" style={{ left: 906 }}><b>Technical skills</b><small>For a specific job or tool</small></div>
            </div>
            <div className="mpx" style={{ height: `calc(var(--rh)*${lanes})` }}>
              {figure}<p className="fst f1">Every big change starts with people.</p><p className="fst f2">Build the human skills first.</p>
              <svg className="lks" viewBox="0 0 1216 418" aria-hidden="true">
                {human.slice(0, 5).map((h, i) => line(h.id, lit.human(h.id), has("human", h.id), GOLD, LIGHTS[i]![2], high / 2 + LIGHTS[i]![3], 268, at.human(h.id) * high))}
                {pairs.map((l) => line(`${l.human_skill_id}-${l.theme_id}`, ready && part >= 1 && now.human === l.human_skill_id && now.theme === l.theme_id, paths.some((p) => p.human === l.human_skill_id && p.theme === l.theme_id), toneOf(l.theme_id), 462, at.human(l.human_skill_id) * high, 572, at.theme(l.theme_id) * high))}
                {technical.flatMap((s) => s.themes.filter((t) => themes.some((x) => x.id === t)).map((t) => line(`${t}-${s.id}`, ready && part >= 3 && now.theme === t && now.skill === s.id, paths.some((p) => p.theme === t && p.skill === s.id), toneOf(t), 782, at.theme(t) * high, 892, at.skill(s.id) * high)))}
              </svg>
              {human.map((h) => node("human", h.id, h.name, lit.human(h.id), at.human(h.id)))}
              {themes.map((t) => node("theme", t.id, t.short_name, lit.theme(t.id), at.theme(t.id), toneOf(t.id)))}
              {technical.map((s) => node("skill", s.id, s.name, lit.skill(s.id), at.skill(s.id)))}
            </div>
          </div>
          <div className="one">
            <div className="fig1">{figure}<div className="who"><b>Human skills</b><span>For everyone, in any job</span><p>They feed every theme. Each theme then asks for technical skills.</p></div></div>
            {controls}
            <div className="stk">
              <div className={`s3 h ${on(who)}`}><small>Human skill</small><b>{who?.name ?? "No link this month"}</b></div>
              <div className={`vl ${on(theme && who && part >= 1)}`}><i /></div>
              <div className={`s3 t ${on(theme && (part >= 2 || !who))}`} style={{ "--c": theme ? toneOf(theme.id) : "#7C8798" } as CSSProperties}><small>Theme</small><b>{theme?.short_name ?? "No signal stresses this yet"}</b></div>
              <div className={`vl ${on(skill && who && part >= 3)}`}><i /></div>
              <div className={`s3 k ${on(skill && (part >= 4 || !who))}`}><small>Technical skill</small><b>{skill?.name ?? (theme ? "None for this theme yet" : "No path yet")}</b></div>
              <div className="row2"><select aria-label="Show one theme" value={pick?.kind === "theme" ? pick.id : ""} onChange={(e) => { opening.finish(); setPlaying(false); go(0, e.target.value ? { kind: "theme", id: e.target.value } : null); }}><option value="">All themes</option>{themes.map((t) => <option key={t.id} value={t.id}>{t.short_name}</option>)}</select></div>
            </div>
          </div>
        </div>
        <button type="button" className="skp sko" onClick={opening.finish}>Skip the opening</button>
      </section>
      <Clouds from="#10161F" left={-300}><div className="w rp3"><button type="button" className="xb" onClick={() => { setPick(null); opening.play(); }}>Replay the opening</button></div></Clouds>
    </>
  );
}
