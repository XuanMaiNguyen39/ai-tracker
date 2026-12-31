"use client";
// The Signals page: the chart, what to do, the theme behind a signal, and the list with its filters.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { angle, distance, point, ringOf, RINGS, type Area, type Theme } from "../lib/radar.ts";
import { LEVELS, levelName, shown, type Kind, type RatingRules } from "../lib/rating.ts";
import { byImportance, chartLines, FUNCTIONS, isJudged, NARROW, placeDots, toneOf, TYPES, WIDE, type Judged, type Proof, type Shape, type Signal } from "../lib/signals.ts";
import { fullDate, monthName, monthYear, type Reader } from "../lib/words.ts";
import { calm, useOpening } from "./motion.tsx";
import { Clouds, Sky } from "./shell.tsx";

type Props = {
  month: string; signals: Signal[]; rules: RatingRules; areas: Area[]; themes: Omit<Theme, "outlooks">[]; header: ReactNode;
  /** The rating rule has not been approved yet. */ sample: boolean;
  chances: Record<string, { percent: number; enough: boolean; independent: number }>;
  /** Chosen on the Radar page. */ theme?: string; signal?: string;
};
const ROLES: [Reader, string, string][] = [["consultant", "Consultant", "Tell a client"], ["engineer", "Engineer", "Build next"], ["student", "Student", "Learn now"]];
const KINDS: Kind[] = ["opportunity", "risk", "rule"];
const NONE = { role: "", kind: "", theme: "", type: "", fn: "", industry: "", region: "" };
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const TODO = [
  { tone: "gold", shape: "opportunity", name: "Gold", what: "A top opportunity", does: "Use it.", roles: ["Raise it with a client.", "Build a small trial.", "Start learning it."] },
  { tone: "critical", shape: "risk", name: "Critical risk", what: "A top risk that needs action now", does: "Protect.", roles: ["Warn clients who use it.", "Check if you use it, then fix it.", "Learn how it happened."] },
  { tone: "act_now", shape: "rule", name: "Act now", what: "A top rule", does: "Comply.", roles: ["Check which clients it covers.", "List the systems it touches.", "Learn what it asks for."] },
] as const;

/** A round opportunity, a diamond risk or a square rule. Hollow means its proof is still weak. */
const Mark = ({ kind, tone, hollow }: { kind: Kind; tone?: string; hollow?: boolean }) => <i className={`mark ${kind}`} data-tone={tone} data-hollow={hollow || undefined} aria-hidden="true" />;

export function Signals({ month, signals, rules, sample, areas, themes, chances, header, theme, signal }: Props) {
  const opening = useOpening("signals-opening", [1700, 3600], Boolean(theme ?? signal));
  const [all, setAll] = useState(Boolean(theme ?? signal) || !signals.some((s) => s.fresh || s.updated));
  const [filter, setFilter] = useState({ ...NONE, theme: theme ?? "" });
  const [more, setMore] = useState(false);
  const [openRow, setOpenRow] = useState(signal ?? "");
  const [picked, setPicked] = useState(signal ?? "");
  const help = useRef<HTMLDialogElement>(null);

  const judged = useMemo(() => signals.filter(isJudged).sort(byImportance), [signals]);
  const inView = (s: Signal) => all || s.fresh || s.updated;
  const matches = (s: Signal) => (!filter.role || Boolean(s.actions[filter.role as Reader])) && (!filter.kind || s.kind === filter.kind) && (!filter.theme || s.themes.includes(filter.theme))
    && (!filter.type || s.type === filter.type) && (!filter.fn || s.functions.includes(filter.fn)) && (!filter.industry || s.industries.includes(filter.industry)) && (!filter.region || s.regions.includes(filter.region));
  const base = signals.filter(inView);
  const dots = judged.filter(inView);
  const listed = base.filter(matches);
  const unjudged = listed.filter((s) => !isJudged(s));
  const chosen = dots.find((s) => s.id === picked) ?? dots.find(matches) ?? dots[0];
  const filtered = Object.values(filter).some(Boolean);
  const fresh = base.filter((s) => s.fresh).length, updated = base.filter((s) => s.updated).length;
  const set = (part: Partial<typeof NONE>) => setFilter({ ...filter, ...part });
  const goTo = (id: string) => setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" }), 80);
  useEffect(() => { if (signal) goTo(signal); else if (theme) goTo("list"); }, []);

  const themeOf = (s: Signal) => themes.find((t) => t.id === s.themes[0]);
  const values = (of: (s: Signal) => string[]) => [...new Set(signals.flatMap(of))].sort();
  const nameOf = (s: Judged) => levelName(s.rating.level, s.kind, s.rating.impact, rules) + (s.rating.needs_proof ? ", needs proof" : "");
  const tones = (tone: string) => dots.filter((s) => toneOf(s) === tone).length;
  const row = (s: Signal) => (
    <Row key={s.id} s={s} open={openRow === s.id} chosen={chosen?.id === s.id} role={filter.role as Reader | ""} rules={rules} theme={themeOf(s)} all={all} label={isJudged(s) ? nameOf(s) : "Not judged yet"}
      toggle={() => { setOpenRow(openRow === s.id ? "" : s.id); if (isJudged(s)) setPicked(s.id); }} />
  );

  return (
    <>
      <section className="first-view" data-step={opening.step} data-done={opening.done || undefined}>
        <Sky seed={3} />
        {header}
        <div className="w split">
          <div className="say">
            <h1>Signals</h1>
            <p className="under-title">What happened, and how much it matters</p>
            <div className="total"><b>{base.length}</b><p>{all ? "signals so far" : `signals in ${monthYear(month)}`}</p></div>
            <p className="note">{all ? `All we have collected, ${monthName(month)} included.` : `${fresh} ${fresh === 1 ? "is" : "are"} new. ${updated ? `${updated} ${updated === 1 ? "is an update to an older one" : "are updates to older ones"}.` : ""}`}{base.length > dots.length && ` ${base.length - dots.length} not judged yet.`}</p>
            <div className="legend" role="group" aria-label="Legend, with the number of signals at each level">
              <p className="small-head">Colour: how important</p>
              <ul>
                <li className="top-line"><Mark kind="opportunity" tone="gold" /><span><strong>Gold</strong><small>Top opportunity</small></span><b>{tones("gold")}</b></li>
                <li><Mark kind="risk" tone="critical" /><span><strong>Critical risk</strong><small>Act fast</small></span><b>{tones("critical")}</b></li>
                {([["act_now", "Act now", "Rules and other top risks"], ["look_closer", "Look closer", "Something is missing"], ["watch", "Watch", "Too early or too small"], ["low_priority", "Low priority", "Small or narrow"]] as const).map(([tone, name, what]) => (
                  <li key={tone}><i className="bar" data-tone={tone} /><span><strong>{name}</strong><small>{what}</small></span><b>{tones(tone)}</b></li>
                ))}
              </ul>
              <p className="small-head">Shape: what kind</p>
              <div className="shapes">
                <span><Mark kind="opportunity" /><span><strong>Opportunity</strong><small>You could gain</small></span></span><span><Mark kind="risk" /><span><strong>Risk</strong><small>It could harm you</small></span></span>
                <span><Mark kind="rule" /><span><strong>Rule</strong><small>You must follow it</small></span></span><span><Mark kind="opportunity" hollow /><span><strong>Needs proof</strong><small>Any hollow shape</small></span></span>
              </div>
            </div>
          </div>

          <div className="chart">
            <div className="chart-head">
              <h2>Signal chart</h2>{sample && <span className="sample">Sample scores</span>}
              <button type="button" className="pill" onClick={() => help.current?.showModal()}>How we score it</button>
              <div className="which" role="group" aria-label="Which signals the chart shows">
                <button type="button" className="pill" aria-pressed={!all} onClick={() => setAll(false)}>{monthName(month)}</button><button type="button" className="pill" aria-pressed={all} onClick={() => setAll(true)}>All time</button>
              </div>
              <p>{dots.length ? "Choose a dot to see its theme below" : "No signal has been judged yet"}</p>
            </div>
            {([["wide", WIDE], ["narrow", NARROW]] as const).map(([size, shape]) => (
              <Chart key={size} size={size} shape={shape} dots={dots} rules={rules} chosen={chosen?.id} dim={(s) => !matches(s)} label={(s) => `${s.name}: ${rules.words[s.kind].name}, ${nameOf(s)}`} choose={(s) => setPicked(s.id)} />
            ))}
            <div className="phone-legend">
              <p><span className="gold-word"><Mark kind="opportunity" tone="gold" />Gold: top opportunity</span><span><Mark kind="risk" tone="critical" />Critical risk</span></p>
              <p>{([["act_now", "Act now"], ["look_closer", "Look closer"], ["watch", "Watch"], ["low_priority", "Low"]] as const).map(([tone, name]) => <span key={tone}><i className="bar" data-tone={tone} />{name}</span>)}</p>
              <p><span><Mark kind="opportunity" />Opportunity</span><span><Mark kind="risk" />Risk</span><span><Mark kind="rule" />Rule</span><span><Mark kind="opportunity" hollow />Needs proof</span></p>
            </div>
          </div>
        </div>
        {!opening.done && <button type="button" className="pill skip-opening" onClick={opening.finish}>Skip the opening</button>}
      </section>

      <section className="dark-part">
        <Sky seed={400} />
        <div className="w replay"><button type="button" className="under-link" onClick={opening.play}>Replay the opening</button></div>
        <div className="w todo">
          <h2>What to do now</h2><p className="under-title">Use it, protect or comply</p>
          <div className="todo-cards">{TODO.map((c) => (
            <div key={c.name} data-tone={c.tone}>
              <h3><Mark kind={c.shape} tone={c.tone} />{c.name}</h3><p>{c.what}</p><p className="sf does">{c.does}</p>
              <ul>{c.roles.map((words, n) => <li key={words}><span>{ROLES[n]![1]}</span><span>{words}</span></li>)}</ul>
            </div>
          ))}</div>
          <details className="aside"><summary>What about a risk that is not urgent?</summary><p>A top risk with nothing urgent to fix, such as official advice, is a white diamond marked “Act now”. The action is still “Protect”.</p></details>
        </div>
      </section>
      <Clouds />

      <div className="w">
        {chosen && <OnRadar s={chosen} name={nameOf(chosen)} rules={rules} areas={areas} themes={themes} chances={chances} open={() => { setFilter(NONE); setOpenRow(chosen.id); goTo(chosen.id); }} />}

        <section id="list" className="list">
          <h2>{all ? "All signals so far" : `Signals in ${monthYear(month)}`}</h2><p className="under-title">Most important first. Open one to read it</p>
          <div className="filters">
            <div><h3>Your role</h3><p>Show only signals useful to you, with one action for each.</p>
              <div className="which" role="group" aria-label="Your role">{([["", "Everyone"], ...ROLES] as const).map(([id, name]) => <button key={id} type="button" className="pill" aria-pressed={filter.role === id} onClick={() => set({ role: id })}>{name}</button>)}</div></div>
            <Pick name="Kind" hint="Good news, bad news or a law." none="All kinds" value={filter.kind} set={(kind) => set({ kind })} options={KINDS.map((k) => [k, `${rules.words[k].name}: ${rules.words[k].means}`])} />
            <Pick name="Theme" hint="Show signals about one big change." none="All themes" value={filter.theme} set={(t) => set({ theme: t })} options={areas.flatMap((a) => themes.filter((t) => t.area_id === a.id).map((t): [string, string] => [t.id, t.name]))} />
          </div>
          <div className="count-line"><p aria-live="polite">{filtered ? `Showing ${listed.length} of ${base.length}` : `Showing all ${base.length}`}</p>
            <button type="button" className="under-link" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Hide extra filters" : "More filters: type, function, industry, region"}</button>
            {filtered && <button type="button" className="under-link" onClick={() => setFilter(NONE)}>Clear all: show every signal again</button>}</div>
          {more && (
            <div className="filters four">
              <Pick name="Type of signal" hint={TYPES[filter.type] ?? "The kind of news, such as a law or a new product."} none="All types" value={filter.type} set={(type) => set({ type })} options={Object.keys(TYPES).map((x) => [x, x])} />
              <Pick name="Business function" hint="Which part of a company it touches." none="All functions" value={filter.fn} set={(fn) => set({ fn })} options={values((s) => s.functions).map((x) => [x, x])} />
              <Pick name="Industry" hint="Which kind of company it is about." none="All industries" value={filter.industry} set={(industry) => set({ industry })} options={values((s) => s.industries).map((x) => [x, x])} />
              <Pick name="Region" hint="Where the news applies." none="All regions" value={filter.region} set={(region) => set({ region })} options={values((s) => s.regions).map((x) => [x, x])} />
            </div>
          )}
          {!base.length && <p className="nothing">No signals yet. They arrive with the monthly update.</p>}
          {base.length > 0 && !listed.length && <p className="nothing">No signals match. Remove a filter, or choose “Clear all”.</p>}
          {LEVELS.map((level) => {
            const group = listed.filter(isJudged).filter((s) => s.rating.level === level).sort(byImportance);
            return group.length > 0 && <div key={level} className="group"><h3><i className="bar" data-tone={level} />{rules.words[level].name}</h3><p>{many(group.length, "signal")}. {rules.words[level].means}</p>{group.map(row)}</div>;
          })}
          {unjudged.length > 0 && <div className="group"><h3>Not judged yet</h3><p>{many(unjudged.length, "signal")}. We have not scored {unjudged.length === 1 ? "it" : "these"}, so {unjudged.length === 1 ? "it is" : "they are"} not on the chart.</p>{unjudged.map(row)}</div>}
        </section>
      </div>

      <dialog ref={help} className="help" aria-labelledby="how-scored" onClick={(e) => { if (e.target === help.current) help.current.close(); }}><div>
        <div className="spread"><h2 id="how-scored">How we score it</h2><button type="button" className="pill dark" onClick={() => help.current?.close()}>Close</button></div>
        <div className="c2">
          <section><h3>Right: higher RICE score</h3><p>How much it could do for the work it takes. RICE: reach, impact, confidence and effort.</p></section>
          <section><h3>Up: bigger need</h3><p>How badly customers and the market need this solved.</p></section>
          <section><h3>The four levels</h3>{LEVELS.map((l) => <p key={l}><strong>{rules.words[l].name}:</strong> {rules.words[l].means}</p>)}</section>
          <section><h3>Shapes and colours</h3>{KINDS.map((k, n) => <p key={k}><strong>{rules.words[k].name}</strong> ({["round", "diamond", "square"][n]}): {rules.words[k].means}</p>)}<p>At the top, gold is an opportunity, red is a critical risk, and white is a rule or another top risk. A hollow shape is big enough to act on, but its proof is still weak.</p></section>
          <section><h3>The scale</h3><p>The scale going right is stretched, so small scores stay readable. The scale going up starts at 5. Dots with the same scores sit side by side.</p></section>
          <section><h3>How far to trust it</h3><p>Most of the levels are our judgement. One step on one of them can move a signal to another level.{sample && " These are sample scores, to be tested on January’s signals."}</p></section>
        </div>
      </div></dialog>
    </>
  );
}

const Pick = ({ name, hint, none, value, set, options }: { name: string; hint: string; none: string; value: string; set: (value: string) => void; options: [string, string][] }) => (
  <div><h3>{name}</h3><p>{hint}</p><select aria-label={name} value={value} onChange={(e) => set(e.target.value)}><option value="">{none}</option>{options.map(([id, words]) => <option key={id} value={id}>{words}</option>)}</select></div>
);

function Chart({ size, shape: c, dots, rules, chosen, dim, label, choose }: { size: "wide" | "narrow"; shape: Shape; dots: Judged[]; rules: RatingRules; chosen?: string; dim: (s: Judged) => boolean; label: (s: Judged) => string; choose: (s: Judged) => void }) {
  const places = useMemo(() => placeDots(dots, rules, c), [dots.map((s) => s.id).join(), rules, c]);
  const { left, top, right, bottom } = c.box;
  const { look, watch, act } = chartLines(rules, c);
  const corner = `M${look} ${top - 10}V${act - 22}Q${look} ${act} ${look + 22} ${act}H${right + 10}V${top - 10}Z`;
  const wide = size === "wide";
  return (
    <div className={`plot ${size}`} style={{ aspectRatio: `${c.width} / ${c.height}` }}>
      <svg viewBox={`0 0 ${c.width} ${c.height}`} aria-hidden="true">
        <defs><linearGradient id={`floor-${size}`} x1="0" y1="1" x2="1" y2="0"><stop offset=".25" stopColor="#1A2331" /><stop offset="1" stopColor="#2C3A54" /></linearGradient>
          <linearGradient id={`top-${size}`} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#8FA2E6" stopOpacity=".14" /><stop offset="1" stopColor="#8FA2E6" stopOpacity=".42" /></linearGradient>
          <clipPath id={`edge-${size}`}><rect x={left} y={top} width={right - left} height={bottom - top} rx="20" /></clipPath></defs>
        <g clipPath={`url(#edge-${size})`}>
          <rect x={left} y={top} width={right - left} height={bottom - top} fill={`url(#floor-${size})`} />
          {[watch, look].map((x) => <rect key={x} x={x} y={top} width={right - x} height={bottom - top} fill="#8FA2E6" fillOpacity=".09" />)}
          <path d={corner} fill="#1B2436" /><path d={corner} fill={`url(#top-${size})`} stroke="#F3F1E8" strokeWidth="2" />
        </g>
        <text x={right - 20} y={wide ? 50 : 27} textAnchor="end" className="zone-top">Act now</text>
        <text x={right - 14} y={bottom - 14} textAnchor="end" className="zone">Look closer</text>
        <text x={watch + 9} y={bottom - (wide ? 14 : 40)} className="zone">Watch</text><text x={left + 14} y={bottom - 14} className="zone">Low priority</text>
        <text x={left + 6} y={c.height - 8} className="axis">{wide ? "Little gain for the work" : "Lower"}</text><text x={right - 6} y={c.height - 8} textAnchor="end" className="axis">Big gain for the work →</text>
        <text transform={`translate(${left - 12} ${bottom - 6}) rotate(-90)`} className="axis">{wide ? "Smaller need" : "Smaller"}</text><text transform={`translate(${left - 12} ${top + 6}) rotate(-90)`} textAnchor="end" className="axis">Bigger need →</text>
      </svg>
      {places.map((p, n) => {
        const s = dots[n]!;
        return (
          <button key={s.id} type="button" className="signal-dot" data-top={s.rating.level === "act_now" || undefined} data-side={p.side ?? "hidden"} data-dim={dim(s) || undefined} aria-pressed={chosen === s.id} aria-label={label(s)} onClick={() => choose(s)}
            style={{ left: `${(p.x / c.width) * 100}%`, top: `${(p.y / c.height) * 100}%`, "--dx": `${Math.round(Math.cos(n * 2.4) * 260 + c.width * 0.62 - p.x)}px`, "--dy": `${Math.round(Math.sin(n * 2.4) * 130 + c.height * 0.46 - p.y)}px` } as CSSProperties}>
            <Mark kind={s.kind} tone={toneOf(s)} hollow={s.rating.needs_proof} /><span data-over={p.x > c.width * 0.6 ? "left" : "right"}>{s.name}</span>
          </button>
        );
      })}
    </div>
  );
}

function OnRadar({ s, name, rules, areas, themes, chances, open }: { s: Judged; name: string; rules: RatingRules; areas: Area[]; themes: Props["themes"]; chances: Props["chances"]; open: () => void }) {
  const theme = themes.find((t) => t.id === s.themes[0]);
  const order = Object.fromEntries(areas.map((a) => [a.id, a.sort_order]));
  const spot = (t: Props["themes"][number]) => { const c = chances[t.id]; return c?.enough ? point(angle(order[t.area_id]!, t.place), distance(c.percent)) : null; };
  const lit = theme && spot(theme);
  const chance = theme && chances[theme.id];
  return (
    <section className="on-radar">
      <h2>On the radar</h2><p className="under-title">The bigger change this signal belongs to</p>
      <div className="linked">
        <div className="chosen" aria-live="polite">
          <p>The signal you chose</p><h3>{s.name}</h3><p className="plainly">{s.fact}</p>
          <p className="sf level"><Mark kind={s.kind} tone={toneOf(s)} hollow={s.rating.needs_proof} />{name === rules.words[s.kind].top && s.kind !== "rule" ? name : `${rules.words[s.kind].name}: ${name}`}</p>
          <p>{rules.words[s.rating.level].means}</p>
          <dl><div><dt>RICE score</dt><dd>{shown(s.rating.rice, 2)}</dd></div><div><dt>Need score</dt><dd>{shown(s.rating.need_score)} out of 10</dd></div></dl>
          <p>The need behind it: {s.rating.need_name}.</p>
        </div>
        <svg viewBox="220 20 360 360" aria-hidden="true">
          {[...RINGS].reverse().map((r, n) => <circle key={r.name} cx="400" cy="200" r={r.edge} fill="#141b26" fillOpacity={0.04 + n * 0.03} stroke="#141b26" strokeOpacity=".3" />)}
          {lit && theme && <path className="link" d={`M131 200C210 200 ${lit.x - 90} ${lit.y} ${lit.x - 15} ${lit.y}`} fill="none" stroke={`var(--${theme.area_id}-ink)`} strokeWidth="2.5" />}
          {themes.map((t) => { const p = spot(t); return p && <g key={t.id} opacity={t === theme ? 1 : 0.3}><circle cx={p.x} cy={p.y} r="11" fill={`var(--${t.area_id}-ink)`} stroke="#fff" strokeWidth="2" />{t === theme && <circle cx={p.x} cy={p.y} r="16" fill="none" stroke="#141b26" strokeWidth="2.5" />}</g>; })}
        </svg>
        <div className="its-theme">{theme ? <><p>Its theme</p><h3>{theme.short_name}</h3><p className="plainly">{chance?.enough ? `${ringOf({ percent: chance.percent } as Parameters<typeof ringOf>[0])}. We give this theme’s prediction a ${chance.percent}% chance of coming true.` : `Too early to say. It has ${chance?.independent ?? 0} of the 5 signals it needs, so it has no dot on the radar yet.`}</p></> : <p className="plainly">This signal belongs to no theme yet.</p>}</div>
      </div>
      <button type="button" className="under-link" onClick={open}>Open this signal</button>
    </section>
  );
}

function Row({ s, open, chosen, role, rules, theme, all, label, toggle }: { s: Signal; open: boolean; chosen: boolean; role: Reader | ""; rules: RatingRules; theme: Props["themes"][number] | undefined; all: boolean; label: string; toggle: () => void }) {
  const action = role && s.actions[role];
  const judged = isJudged(s) ? s : null;
  return (
    <article className="signal-row" id={s.id} data-chosen={chosen || undefined}>
      <button type="button" className="row-head" aria-expanded={open} onClick={toggle}>
        <span><strong className="sf">{s.name}</strong><small>{s.fact.replace(/\.$/, "")}{s.updated ? ". Updated this month" : s.fresh && all ? ". New this month" : ""}{judged?.rating.needs_proof ? ". Needs proof" : ""}{s.provisional ? ". Provisional" : ""}</small></span>
        <span className="chips">{judged && <span className="chip"><Mark kind={judged.kind} tone={toneOf(judged)} hollow={judged.rating.needs_proof} />{judged.rating.level === "act_now" && judged.kind !== "rule" && toneOf(judged) !== "act_now" ? rules.words[judged.kind].top : rules.words[judged.kind].name}</span>}
          {theme && <span className="chip-theme"><i style={{ background: `var(--${theme.area_id}-ink)` }} />{theme.short_name}</span>}</span>
        <span className="plus" aria-hidden="true">{open ? "–" : "+"}</span>
      </button>
      {role && action && <p className="for-role"><strong>{ROLES.find(([id]) => id === role)![2]}:</strong> {action}</p>}
      {open && (
        <div className="body">
          <div>
            <div><h4>What happened</h4><p><strong>{s.title}.</strong> {s.what}</p></div>
            {!role && Object.keys(s.actions).length > 0 && <div><h4>What you could do</h4>{ROLES.map(([id, name]) => s.actions[id] && <p key={id}><strong>{name}s:</strong> {s.actions[id]}</p>)}</div>}
            {(s.type || s.functions.length > 0) && <div className="tags">{s.type && <div><strong className="sf">{s.type}</strong><span>{TYPES[s.type]}</span></div>}{s.functions.map((f) => <div key={f}><strong className="sf">{f}</strong><span>{FUNCTIONS[f] ?? "The part of a company it touches."}</span></div>)}</div>}
            <div className="proofs"><h4>Evidence</h4><Side name="For" list={s.for} /><Side name="Against" list={s.against} extra={s.against.length ? null : s.caution} /></div>
            <p className="fine">{s.industries.length > 0 && `Industry: ${s.industries.join(", ")}. `}{s.regions.length > 0 && `Region: ${s.regions.join(", ")}. `}{s.reviewed ? "Reviewed by a person." : "Not yet reviewed by a person."}</p>
          </div>
          <div className="scored">{judged ? <Scored s={judged} label={label} rules={rules} /> : <><h4>Not judged yet</h4><p>We have not scored this signal, so it has no dot on the chart. It gets a score when there is evidence to judge.</p></>}</div>
        </div>
      )}
    </article>
  );
}

const Side = ({ name, list, extra }: { name: string; list: Proof[]; extra?: string | null }) => (
  <div><strong>{name}</strong><div>{list.map((p, n) => (
    <p key={n}>{p.text}. <span>{p.url ? <a href={p.url} target="_blank" rel="noopener noreferrer">{p.publisher}</a> : p.publisher}{p.date && `, ${fullDate(p.date)}`}</span></p>
  ))}{extra && <p>{extra}</p>}{!list.length && !extra && <p>None recorded yet.</p>}</div></div>
);

function Scored({ s, label, rules }: { s: Judged; label: string; rules: RatingRules }) {
  const r = s.rating;
  const parts: [string, number, number, string][] = [
    ["Reach: who it touches", rules.reach.indexOf(r.reach) + 1, rules.reach.length, r.reach_reason], ["Impact: what it changes", rules.impact.indexOf(r.impact) + 1, rules.impact.length, r.impact_reason],
    ["Confidence: how well proven", r.proof, rules.confidence.length - 1, rules.words.confidence[r.proof]!], ["Effort: the first useful step", rules.effort.indexOf(r.effort) + 1, rules.effort.length, `${r.effort_reason} Less effort gives a higher score.`],
  ];
  const most = (Math.max(...rules.reach) * Math.max(...rules.impact)) / Math.min(...rules.effort);
  return (
    <>
      <h4>{label}: how it scored</h4>
      <div className="score"><strong>RICE score</strong><b>{shown(r.rice, 2)}</b></div>
      <small>Reach × impact × confidence ÷ effort: {r.reach} × {r.impact} × {r.confidence}% ÷ {r.effort}. The highest possible is {most}.</small>
      {parts.map(([name, level, of, words]) => <div key={name}><div className="part"><strong>{name}</strong><span className="steps-of" role="img" aria-label={`${level} out of ${of}`}>{Array.from({ length: of }, (_, n) => <i key={n} data-on={n < level || undefined} />)}</span></div><small>{words}</small></div>)}
      <div className="score"><strong>Need score</strong><b>{shown(r.need_score)}</b></div>
      <small>Out of 10. How much this need matters, how poorly it is met today, and how big its market is. The need: {r.need_name}.</small>
      <small>{shown(r.need_evidence)} from the evidence. {r.need_priority > 0 ? `Plus ${shown(r.need_priority)}, added because this radar focuses on enterprise, consulting and software work.` : "No extra point was added."}</small>
      {r.held_reason && <small><strong>Held at Look closer:</strong> {r.held_reason}.</small>}
      {r.override_reason && <small><strong>Lowered by a person:</strong> {r.override_reason}.</small>}
      {s.points !== null && <div className="value"><strong>Value score</strong><small>How much benefit has been proven so far: {shown(s.points, 0)} out of 100.</small></div>}
    </>
  );
}
