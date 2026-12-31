"use client";
// The chart on the Skills page: one path at a time, from a human skill to a theme to a technical skill.
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { list } from "../lib/words.ts";
import { pathsThrough, skillPaths, type Path, type Pick, type SkillPage } from "../lib/skills.ts";
import { PERSON } from "./figures.ts";
import { calm, useOpening } from "./motion.tsx";

/** How long each part of a path takes: the human skill, its line, the theme, its line, then the whole path rests. */
const PACE = [700, 1050, 650, 1050, 1900];
const DONE = 4;
// Where the three columns start and end, in hundredths of the chart's width
const X = { heart: 10.7, human: [22, 38], theme: [47, 64.5], skill: [73.4, 100] } as const;
const curve = (x1: number, y1: number, x2: number, y2: number) => `M${x1} ${y1}C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`;

export const Person = () => <g id="person-dots" className="dots">{PERSON.map(([x, y, r, o], n) => <circle key={n} cx={x} cy={y} r={r / 10} opacity={o / 100} />)}</g>;

export function SkillChart({ human, themes, technical, links, header }: Omit<SkillPage, "rows" | "certifications"> & { header: ReactNode }) {
  const opening = useOpening("skills-opening", [200, 2800, 4300, 4900, 5500, 6200]);
  const every = useMemo(() => skillPaths({ human, technical, links }), [human, technical, links]);
  const [pick, setPick] = useState<Pick | null>(null);
  const [n, setN] = useState(0);
  const [part, setPart] = useState(DONE);
  const [playing, setPlaying] = useState(true);
  const [all, setAll] = useState(true); // every path at once, still: without JavaScript, or when the device asks for less movement
  const paths = pathsThrough(every, pick);
  const now: Path = paths[n % paths.length]!;
  const last = now.theme && now.skill ? DONE : 0;

  useEffect(() => { if (opening.done && !calm()) { setAll(false); setN(0); setPart(0); } }, [opening.done]);
  useEffect(() => {
    if (all || !opening.done) return;
    const held = () => document.hidden || document.documentElement.hasAttribute("data-still");
    let timer = 0;
    const wait = (ms: number) => {
      timer = window.setTimeout(() => {
        if (part < last) setPart(part + 1);
        else if (playing && !held()) { setN((n + 1) % paths.length); setPart(0); }
        else if (playing) wait(1000);
      }, ms);
    };
    wait(part >= last ? PACE[DONE]! : PACE[part]!);
    return () => clearTimeout(timer);
  }, [all, opening.done, part, n, playing, pick, last, paths.length]);

  const show = (to: number, through: Pick | null = pick) => { opening.finish(); setPick(through); setN(to); setPart(calm() ? DONE : 0); if (!calm()) setAll(false); };
  const step = (by: number) => {
    setPlaying(false);
    if (all) setAll(false);
    if (paths.length > 1) show((n + by + paths.length) % paths.length);
    else { const from = Math.max(0, every.findIndex((p) => p.human === now.human && p.theme === now.theme && p.skill === now.skill)); show((from + by + every.length) % every.length, null); }
  };
  const choose = (kind: Pick["kind"], id: string | number) => { setPlaying(false); setAll(false); show(0, pick?.kind === kind && pick.id === id ? null : { kind, id }); };

  const y = {
    human: (id: string) => ((human.findIndex((h) => h.id === id) + 0.5) / human.length) * 100,
    theme: (id: string) => ((themes.findIndex((t) => t.id === id) + 0.5) / themes.length) * 100,
    skill: (id: number) => ((technical.findIndex((s) => s.id === id) + 0.5) / technical.length) * 100,
  };
  const ready = opening.done;
  const lit = {
    human: (id: string) => ready && !all && now.human === id, theme: (id: string) => ready && !all && now.theme === id && (part >= 2 || !now.human), skill: (id: number) => ready && !all && now.skill === id && (part >= 4 || !now.human),
  };
  const dim = (kind: Pick["kind"], id: string | number) => (pick && !paths.some((p) => p[kind] === id)) || undefined;
  const theme = themes.find((t) => t.id === now.theme), skill = technical.find((s) => s.id === now.skill), person = human.find((h) => h.id === now.human);
  const drawn = all ? every.filter((p) => p.theme) : now.theme && now.human ? [now] : [];
  const says = all ? "Every link we stored this month, all at once."
    : !person ? `No signal links to ${theme?.short_name ?? skill?.name} this month.`
    : !theme ? `${person.name} helps in any job. No signal stresses it yet, so it has no path.`
    : `${person.name} helps with ${theme.short_name}, which calls for: ${skill!.name}. Seen in ${list(now.signals)}.`;

  const controls = (
    <div className="controls">
      <button type="button" className="next-path" onClick={() => step(1)}>Next path <span aria-hidden="true">→</span></button>
      <button type="button" className="pill" onClick={() => step(-1)}>Back</button>
      <button type="button" className="pill" onClick={() => { if (playing && !all) { setPlaying(false); setPart(DONE); } else { setPlaying(true); show(0, null); } }}>{playing && !all ? "Pause" : "Play all"}</button>
      <div className="caption" aria-live={playing ? "off" : "polite"}><b>{all ? `${drawn.length} paths` : `Path ${(n % paths.length) + 1} of ${paths.length}`}</b>{pick && <button type="button" className="under-link" onClick={() => show(0, null)}>Show every path</button>}<p>{says}</p></div>
    </div>
  );
  const node = (kind: Pick["kind"], id: string | number, name: string, on: boolean, top: number, tone?: string) => (
    <button key={id} type="button" className={`node of-${kind}`} data-lit={on || undefined} data-dim={dim(kind, id)} aria-pressed={pick?.kind === kind && pick.id === id} style={{ top: `${top}%`, "--tone": tone && `var(--${tone})` } as CSSProperties} onClick={() => choose(kind, id)}>{name}</button>
  );

  return (
    <section className="first-view" data-step={opening.step} data-done={opening.done || undefined} style={{ "--rows": themes.length } as CSSProperties}>
      {header}
      <div className="w chart">
        <div className="top-row"><div><h1>Skills</h1><p className="under-title">What to learn next, and why</p></div>{controls}</div>
        <div className="heads"><div><h2>Human skills</h2><p className="for-all">For everyone, in any job</p></div><div><h2>Themes</h2><p>The big changes we follow</p></div><div><h2>Technical skills</h2><p>For a specific job or tool</p></div></div>
        <div className="web">
          <div className="person"><svg viewBox="0 0 230 336" aria-hidden="true"><Person /><circle className="heart" cx="115" cy="142" r="6" /></svg></div>
          <p className="opening-words one">Every big change starts with people.</p><p className="opening-words two">Build the human skills first.</p>
          <svg className="lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" data-all={all || undefined}>
            {drawn.map((p) => { const tone = `var(--${themes.find((t) => t.id === p.theme)!.area_id})`; return (
              <g key={`${p.human}${p.theme}${p.skill}${n}`}>
                <path stroke="#ffd98a" d={curve(X.heart, 50, X.human[0], y.human(p.human!))} />
                {(all || part >= 1) && <path stroke={tone} d={curve(X.human[1], y.human(p.human!), X.theme[0], y.theme(p.theme!))} />}
                {(all || part >= 3) && <path stroke={tone} d={curve(X.theme[1], y.theme(p.theme!), X.skill[0], y.skill(p.skill!))} />}
              </g>
            ); })}
            {!all && now.human && !now.theme && <path key={n} stroke="#ffd98a" d={curve(X.heart, 50, X.human[0], y.human(now.human))} />}
          </svg>
          {human.map((h) => node("human", h.id, h.name, lit.human(h.id), y.human(h.id)))}
          {themes.map((t) => node("theme", t.id, t.short_name, lit.theme(t.id), y.theme(t.id), t.area_id))}
          {technical.map((s) => node("skill", s.id, s.name, lit.skill(s.id), y.skill(s.id)))}
        </div>
        <div className="on-phone">
          {all ? <ul className="all-paths">{every.map((p) => { const t = themes.find((x) => x.id === p.theme); return <li key={`${p.human}${p.theme}${p.skill}`}><b>{human.find((h) => h.id === p.human)!.name}</b>{t ? `${t.short_name}, then ${technical.find((s) => s.id === p.skill)!.name}` : "No signal stresses this yet"}</li>; })}</ul> : <>
            <div className="box of-human" data-lit={(person && ready) || undefined}><small>Human skill</small><b>{person?.name ?? "No link this month"}</b></div><i data-lit={(part >= 1 && theme && person) || undefined} />
            <div className="box of-theme" data-lit={(theme && lit.theme(theme.id)) || undefined} style={{ "--tone": theme && `var(--${theme.area_id})` } as CSSProperties}><small>Theme</small><b>{theme?.short_name ?? "No signal stresses this yet"}</b></div><i data-lit={part >= 3 || undefined} />
            <div className="box of-skill" data-lit={(skill && lit.skill(skill.id)) || undefined}><small>Technical skill</small><b>{skill?.name ?? "No path yet"}</b></div></>}
          <select aria-label="Show one theme" value={pick?.kind === "theme" ? pick.id : ""} onChange={(e) => { setPlaying(false); show(0, e.target.value ? { kind: "theme", id: e.target.value } : null); }}><option value="">All themes</option>{themes.map((t) => <option key={t.id} value={t.id}>{t.short_name}</option>)}</select>
        </div>
      </div>
      <button type="button" className="pill skip-opening" onClick={opening.done ? () => { setPick(null); opening.play(); } : opening.finish}>{opening.done ? "Replay the opening" : "Skip the opening"}</button>
    </section>
  );
}
