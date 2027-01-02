"use client";
// The Signals page: the chart, what to do, the theme behind a signal, and the list with its filters.
import { aChance } from "../lib/themes.ts";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { angle, point, ringOf, type Area, type Theme } from "../lib/radar.ts";
import { LEVELS, levelName, shown, type Kind, type RatingRules } from "../lib/rating.ts";
import { keepInAddress } from "../lib/address.ts";
import { allByDefault, byImportance, chartLines, FILTERS, FUNCTIONS, isJudged, NARROW, placeDots, placeGroup, toneOf, TYPES, WIDE, type Filter, type Judged, type Proof, type Shape, type Signal, type Tone, type View } from "../lib/signals.ts";
import type { Saved } from "../lib/saved.ts";
import { count, fullDate, monthName, monthYear, type Reader } from "../lib/words.ts";
import { FirstMoment, calm, useOpening } from "./motion.tsx";
import { Help } from "./help.tsx";
import { Outside } from "./marks.tsx";
import { SaveButton, SavedList, SaveLine, useSaved, type Saving } from "./saved.tsx";
import { Swirl } from "./swirl.tsx";

type Props = {
  month: string; signals: Signal[]; rules: RatingRules; areas: Area[]; themes: Omit<Theme, "outlooks">[]; header: ReactNode; sky: ReactNode; sky2: ReactNode; clouds: ReactNode;
  /** The rating rule has not been approved yet. */ sample: boolean;
  chances: Record<string, { percent: number; enough: boolean; independent: number }>;
  /** What the address asks for. */ first: View;
  /** The signals saved so far. */ saved: Saved;
};
const ROLES: [Reader, string, string][] = [["consultant", "Consultant", "Tell a client"], ["engineer", "Engineer", "Build next"], ["student", "Student", "Learn now"]];
const KINDS: Kind[] = ["opportunity", "risk", "rule"];
/** More low-priority signals than this stand on the chart as one number. */
const FEW = 4;
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const TODO = [
  { tone: "gold", shape: "opportunity", name: "Gold", what: "A top opportunity", does: "Use it.", roles: ["Raise it with a client.", "Build a small trial.", "Start learning it."] },
  { tone: "critical", shape: "risk", name: "Critical risk", what: "A top risk that needs action now", does: "Protect.", roles: ["Warn clients who use it.", "Check if you use it, then fix it.", "Learn how it happened."] },
  { tone: "act_now", shape: "rule", name: "Act now", what: "A top rule", does: "Comply.", roles: ["Check which clients it covers.", "List the systems it touches.", "Learn what it asks for."] },
] as const;

const TONES: Record<Tone, string> = { gold: "#FFC53A", critical: "#FF4D74", act_now: "#F3F1E8", look_closer: "#9BE8FF", watch: "#5C86FF", low_priority: "#7D8797" };
const AREA = { people: "#B8541C", business: "#3F56A6", technology: "#1E8562" } as const;

/** A round opportunity, a diamond risk or a square rule, in the colour of its level. "lt" adds a dark edge, for white paper. */
const Mark = ({ kind, tone = "act_now", light }: { kind?: Kind; tone?: Tone; light?: boolean }) => <i className={`kx ${light ? "lt " : ""}${kind ? `k${KINDS.indexOf(kind)}` : ""}`} style={{ background: TONES[tone] }} aria-hidden="true" />;
const Hollow = () => <i className="kx ho" aria-hidden="true" />;
const Bar = ({ tone }: { tone: Tone }) => <i className="ck" style={{ background: TONES[tone] }} aria-hidden="true" />;
const Kind3 = [["opportunity", "Opportunity", "You could gain"], ["risk", "Risk", "It could harm you"], ["rule", "Rule", "You must follow it"]] as const;

export function Signals({ month, signals, rules, sample, areas, themes, chances, header, sky, sky2, clouds, first, saved }: Props) {
  const [asked] = useState(Boolean(first.signal) || Object.values(first.filter).some(Boolean)); // as the page was opened, not as it is now
  const opening = useOpening("signals-opening", [1700, 3600], asked);
  const [all, setAll] = useState(first.all);
  const [filter, setFilter] = useState(first.filter);
  const [more, setMore] = useState(Boolean(first.filter.month || first.filter.type || first.filter.function || first.filter.industry || first.filter.region));
  const [openRow, setOpenRow] = useState(first.signal);
  const [picked, setPicked] = useState(first.signal);
  const [low, setLow] = useState(false);
  const [helping, setHelping] = useState(false);

  const saving = useSaved(saved);
  const kept = signals.filter((s) => saving.saved[s.id]);

  const judged = useMemo(() => signals.filter(isJudged).sort(byImportance), [signals]);
  const inView = (s: Signal) => all || s.fresh || s.updated;
  const matches = (s: Signal) => (!filter.role || Boolean(s.actions[filter.role as Reader])) && (!filter.kind || s.kind === filter.kind) && (!filter.theme || s.themes.includes(filter.theme)) && (!filter.month || s.month === filter.month)
    && (!filter.type || s.type === filter.type) && (!filter.function || s.functions.includes(filter.function)) && (!filter.industry || s.industries.includes(filter.industry)) && (!filter.region || s.regions.includes(filter.region));
  const base = signals.filter(inView);
  const dots = judged.filter(inView);
  const listed = base.filter(matches);
  const unjudged = listed.filter((s) => !isJudged(s));
  const chosen = dots.find((s) => s.id === picked) ?? dots.find(matches) ?? dots[0];
  const filtered = Object.values(filter).some(Boolean);
  const fresh = base.filter((s) => s.fresh).length, updated = base.filter((s) => s.updated).length;
  const set = (part: Partial<Filter>) => { setFilter({ ...filter, ...part }); if (part.month) setAll(true); };
  const goTo = (id: string) => setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" }), 80);
  /** Opens a signal wherever it is: out of the filters, in another month or under "Show more". */
  const goToSignal = (s: Signal) => { setFilter(FILTERS); if (!inView(s)) setAll(true); setOpenRow(s.id); if (isJudged(s)) setPicked(s.id); goTo(s.id); setTimeout(() => document.querySelector<HTMLElement>(`#${s.id} .rh`)?.focus({ preventScroll: true }), 90); };
  useEffect(() => { if (first.signal) goTo(first.signal); else if (asked) goTo("s3"); }, []);
  // The address always says what is on the page, so it can be reloaded, kept or shared
  const arrived = useRef(false);
  useEffect(() => {
    if (!arrived.current) { arrived.current = true; return; }
    keepInAddress({ ...filter, signal: openRow, view: all === allByDefault(signals, filter, openRow) ? "" : all ? "all" : "month" });
  }, [all, filter, openRow]);

  const themeOf = (s: Signal) => themes.find((t) => t.id === s.themes[0]);
  const values = (of: (s: Signal) => string[]) => [...new Set(signals.flatMap(of))].sort();
  const nameOf = (s: Judged) => levelName(s.rating.level, s.kind, s.rating.impact, rules) + (s.rating.needs_proof ? ", needs proof" : "");
  const tones = (tone: string) => dots.filter((s) => toneOf(s) === tone).length;
  const row = (s: Signal) => (
    <Row key={s.id} s={s} saving={saving} open={openRow === s.id} chosen={chosen?.id === s.id} role={filter.role as Reader | ""} rules={rules} sample={sample} theme={themeOf(s)} all={all} label={isJudged(s) ? nameOf(s) : "Not judged yet"}
      toggle={() => { setOpenRow(openRow === s.id ? "" : s.id); if (isJudged(s)) setPicked(s.id); }} />
  );

  const month0 = monthName(month);
  const pill = (on: boolean, name: string, choose: () => void) => <button key={name} type="button" aria-pressed={on} className={on ? "on" : ""} onClick={choose}>{name}</button>;
  return (
    <>
      <section className={`op1 bn dk ${opening.names}`} suppressHydrationWarning>
        {!asked && <FirstMoment of="signals-opening" />}
        {sky}
        {!opening.done && <><Swirl /><div className="swl" aria-hidden="true" /></>}
        {header}
        <div className="w g" id="s1">
          <div className="lead"><h1 className="h1">Signals</h1><p className="in">What happened, and how much it matters</p>
            <div className="cnt"><b>{base.length}</b><p>{all ? "signals so far" : `signals in ${monthYear(month)}`}</p></div>
            <p className="up">{all ? `All we have collected, ${month0} included.` : `${fresh} ${fresh === 1 ? "is" : "are"} new. ${updated ? `${updated} ${updated === 1 ? "is an update to an older one" : "are updates to older ones"}.` : ""}`}{base.length > dots.length && ` ${base.length - dots.length} not judged yet.`}</p>
            <div className="lgd" role="group" aria-label="Legend, with the number of signals at each level"><p className="lh">Colour: how important</p>
              <ul className="lv">
                <li className="gd"><Mark kind="opportunity" tone="gold" /><span><strong>Gold</strong><small>Top opportunity</small></span><b>{tones("gold")}</b></li>
                <li><Mark kind="risk" tone="critical" /><span><strong>Critical risk</strong><small>Act fast</small></span><b>{tones("critical")}</b></li>
                {([["act_now", "Act now", "Rules and other top risks"], ["look_closer", "Look closer", "Something is missing"], ["watch", "Watch", "Too early or too small"], ["low_priority", "Low priority", "Small or narrow"]] as const).map(([tone, name, what]) => <li key={tone}><Bar tone={tone} /><span><strong>{name}</strong><small>{what}</small></span><b>{tones(tone)}</b></li>)}
              </ul>
              <p className="lh">Shape: what kind <button type="button" className="xb shw" onClick={() => setHelping(true)}>What the shapes mean</button></p>
              <div className="shp">{Kind3.map(([kind, name, what]) => <span key={kind}><Mark kind={kind} /><span><strong>{name}</strong><small>{what}</small></span></span>)}<span><Hollow /><span><strong>Needs proof</strong><small>Any hollow shape</small></span></span></div>
            </div>
          </div>

          <div className="cb">
            <div className="ch1"><div><h2><span className="k">1</span>Signal chart</h2></div>{sample && <span className="smp">Sample scores</span>}
              <button type="button" className="hwb" onClick={() => setHelping(true)}>How we score it</button>
              <div className="rl" role="group" aria-label="Which signals the chart shows">{pill(!all, month0, () => { setAll(false); if (filter.month) setFilter({ ...filter, month: "" }); })}{pill(all, "All time", () => setAll(true))}</div>
              <p className="in" style={{ flex: "1 1 100%" }}>{dots.length ? "Choose a dot to see its theme below" : "No signal has been judged yet"}</p></div>
            <Chart dots={dots} rules={rules} all={all} chosen={chosen?.id} dim={(s) => !matches(s)} filtered={filtered} toLow={() => { setLow(true); goTo("low"); }} label={(s) => `${s.name}: ${rules.words[s.kind].name}, ${nameOf(s)}`} choose={(s) => setPicked(s.id)} />
            <div className="lp ph"><p><span className="gd2"><Mark kind="opportunity" tone="gold" />Gold: top opportunity</span><span><Mark kind="risk" tone="critical" />Critical risk</span></p>
              <p>{([["act_now", "Act now"], ["look_closer", "Look closer"], ["watch", "Watch"], ["low_priority", "Low"]] as const).map(([tone, name]) => <span key={tone}><Bar tone={tone} />{name}</span>)}</p>
              <p>{Kind3.map(([kind, name]) => <span key={kind}><Mark kind={kind} />{name}</span>)}<span><Hollow />Needs proof</span></p></div>
          </div>
        </div>
        {!opening.done && <button type="button" className="skp sko" onClick={opening.finish}>Skip the opening</button>}
      </section>

      <Help title="How we score it" open={helping} close={() => setHelping(false)}>
        <section><h3>Right: higher RICE score</h3><p>How much it could do for the work it takes. RICE: reach, impact, confidence and effort.</p></section>
        <section><h3>Up: bigger need</h3><p>How badly customers and the market need this solved.</p></section>
        <section><h3>The four levels</h3>{LEVELS.map((l) => <p key={l} style={{ marginTop: 6 }}><strong>{rules.words[l].name}:</strong> {rules.words[l].means}</p>)}</section>
        <section><h3>Shapes and colours</h3>{KINDS.map((k, n) => <p key={k} style={{ marginTop: 6 }}><strong>{rules.words[k].name}</strong> ({["round", "diamond", "square"][n]}): {rules.words[k].means}</p>)}<p style={{ marginTop: 6 }}>Colour shows importance, from grey (low priority) through blue and pale blue to the top level. At the top, gold is an opportunity, red is a critical risk, and white is a rule or another top risk. A hollow shape is big enough to act on, but its proof is still weak.</p></section>
        <section><h3>The scale</h3><p>The scale going right is stretched, so small scores stay readable. The scale going up starts at 5.{sample && " These are sample scores, to be tested on January’s signals."}</p></section>
      </Help>

      <section className="bn dk">{sky2}
        <div className="w rp3"><button type="button" className="xb" onClick={opening.play}>Replay the opening</button></div>
        <div className="w top"><h2>What to do now</h2><p className="in">Use it, protect or comply</p>
          <div className="tpg">{TODO.map((c) => (
            <div key={c.name} className="tc" style={{ "--c": TONES[c.tone] } as CSSProperties}><h3><Mark kind={c.shape} tone={c.tone} />{c.name}</h3><p className="mu">{c.what}</p><p className="do">{c.does}</p>
              <ul>{c.roles.map((words, n) => <li key={words}><span>{ROLES[n]![1]}</span><span>{words}</span></li>)}</ul></div>
          ))}</div>
          <details className="xp" style={{ marginTop: 14 }}><summary>What about a risk that is not urgent?</summary><p>A top risk with nothing urgent to fix, such as official advice, is a white diamond marked “Act now”. The action is still “Protect”.</p></details></div>
      </section>
      {clouds}

      <div className="w">
        {chosen && <OnRadar s={chosen} name={nameOf(chosen)} rules={rules} areas={areas} themes={themes} chances={chances} open={() => { setFilter(FILTERS); setOpenRow(chosen.id); goTo(chosen.id); }} />}

        <section id="s3" className="s3">
          <h2><span className="k">3</span>{all ? "All signals so far" : "All signals"}</h2><p className="in">Most important first. Open one to read it, or press its star to save it</p>
          <p><a className="ln" href="#saved" onClick={(e) => { e.preventDefault(); goTo("saved"); document.getElementById("saved")?.focus({ preventScroll: true }); }}>See your saved signals ({kept.length}) ↓</a></p>
          <div className="fl">
            <div><h3>Your role</h3><p className="mu">Show only signals useful to you, with one action for each.</p>
              <div className="rl" role="group" aria-label="Your role">{([["", "Everyone"], ...ROLES] as const).map(([id, name]) => pill(filter.role === id, name, () => set({ role: id })))}</div></div>
            <Pick name="Kind" hint="Good news, bad news or a law." none="All kinds" value={filter.kind} set={(kind) => set({ kind })} options={KINDS.map((k) => [k, `${rules.words[k].name}: ${rules.words[k].means}`])} />
            <Pick name="Theme" hint="Show signals about one big change." none={`All ${count(themes.length).toLowerCase()} themes`} value={filter.theme} set={(t) => set({ theme: t })} options={areas.flatMap((a) => themes.filter((t) => t.area_id === a.id).map((t): [string, string] => [t.id, t.name]))} />
          </div>
          <div className="bar"><p aria-live="polite">{filtered ? `Showing ${listed.length} of ${base.length}` : `Showing all ${base.length}`}</p>
            <button type="button" className="ln" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Hide extra filters" : "More filters: month, type, function, industry, region"}</button>
            {filtered && <button type="button" className="ln" onClick={() => setFilter(FILTERS)}>Clear all: show every signal again</button>}</div>
          {more && (
            <div className="fl m4">
              <Pick name="Month" hint="When it happened." none="All months" value={filter.month} set={(m) => set({ month: m })} options={values((s) => [s.month]).reverse().map((m) => [m, monthYear(`${m}-01`)])} />
              <Pick name="Type of signal" hint={TYPES[filter.type] ?? "The kind of news, such as a law or a new product."} none="All types" value={filter.type} set={(type) => set({ type })} options={Object.keys(TYPES).map((x) => [x, x])} />
              <Pick name="Business function" hint="Which part of a company it touches." none="All functions" value={filter.function} set={(fn) => set({ function: fn })} options={values((s) => s.functions).map((x) => [x, x])} />
              <Pick name="Industry" hint="Which kind of company it is about." none="All industries" value={filter.industry} set={(industry) => set({ industry })} options={values((s) => s.industries).map((x) => [x, x])} />
              <Pick name="Region" hint="Where the news applies." none="All regions" value={filter.region} set={(region) => set({ region })} options={values((s) => s.regions).map((x) => [x, x])} />
            </div>
          )}
          {!base.length && <p style={{ marginTop: 24 }}>No signals yet. They arrive with the monthly update.</p>}
          {base.length > 0 && !listed.length && <p style={{ marginTop: 24 }}>No signals match. Remove a filter, or choose “Clear all”.</p>}
          {LEVELS.map((level) => {
            const group = listed.filter(isJudged).filter((s) => s.rating.level === level).sort(byImportance);
            const rest = level === "low_priority" && group.length > FEW + 2 ? group.slice(FEW) : [];
            return group.length > 0 && <div key={level} id={level === "low_priority" ? "low" : undefined} className="lvg"><div className="gh"><h3><Mark tone={level} light />{rules.words[level].name}</h3><p className="mu">{many(group.length, "signal")}. {rules.words[level].means}</p></div>{group.slice(0, group.length - rest.length).map(row)}
              {rest.length > 0 && <details className="mre" open={low || rest.some((s) => s.id === openRow)} onToggle={(e) => setLow(e.currentTarget.open)}><summary>{low || rest.some((s) => s.id === openRow) ? "Show fewer" : `Show ${rest.length} more`}</summary>{rest.map(row)}</details>}</div>;
          })}
          {unjudged.length > 0 && <div><div className="gh"><h3>Not judged yet</h3><p className="mu">{many(unjudged.length, "signal")}. We have not scored {unjudged.length === 1 ? "it" : "these"}, so {unjudged.length === 1 ? "it is" : "they are"} not on the chart.</p></div>{unjudged.map(row)}</div>}
        </section>
      </div>
      <SavedList signals={[...signals].sort((a, b) => Number(isJudged(b)) - Number(isJudged(a)) || (isJudged(a) && isJudged(b) ? byImportance(a, b) : 0))} saving={saving} goTo={goToSignal}
        level={(s) => <span className="kc">{isJudged(s) ? <><Mark kind={s.kind} tone={toneOf(s)} light />{nameOf(s)}</> : "Not judged yet"}</span>} />
    </>
  );
}

const Pick = ({ name, hint, none, value, set, options }: { name: string; hint: string; none: string; value: string; set: (value: string) => void; options: [string, string][] }) => (
  <div><h3>{name}</h3><p className="mu">{hint}</p><select aria-label={name} value={value} onChange={(e) => set(e.target.value)}><option value="">{none}</option>{options.map(([id, words]) => <option key={id} value={id}>{words}</option>)}</select></div>
);

const GROUP = { act_now: "g0", look_closer: "g1", watch: "g2", low_priority: "g3" } as const;
const SIDE = { right: "R", left: "L", above: "T", below: "B" } as const;

/** One set of dots for both shapes of the chart: --x and --y place a dot on a laptop, --a and --b on a phone. */
function Chart({ dots: every, rules, all, chosen, dim, filtered, label, choose, toLow }: { dots: Judged[]; filtered: boolean; toLow: () => void; rules: RatingRules; all: boolean; chosen?: string; dim: (s: Judged) => boolean; label: (s: Judged) => string; choose: (s: Judged) => void }) {
  // Many low-priority signals say little one by one, so they stand together as one number. A chosen one still has its own dot.
  const low = every.filter((s) => s.rating.level === "low_priority" && !(filtered && dim(s)));
  const grouped = low.length > FEW ? low.filter((s) => s.id !== chosen) : [];
  const dots = every.filter((s) => !grouped.includes(s));
  const ids = every.map((s) => s.id).join() + grouped.length + chosen;
  const [wide, narrow, far, near] = useMemo(() => { const g = grouped.length ? [placeGroup(grouped, rules, WIDE), placeGroup(grouped, rules, NARROW)] as const : []; return [placeDots(dots, rules, WIDE, g[0], chosen), placeDots(dots, rules, NARROW, g[1], chosen), g[0], g[1]]; }, [ids, rules]);
  const at = (n: number, of: number) => `${((n / of) * 100).toFixed(2)}%`;
  return (
    <div className="mpp">
      <Field id="cl" c={WIDE} rules={rules} /><Field id="cp1" c={NARROW} rules={rules} />
      {dots.map((s, n) => {
        const w = wide[n]!, p = narrow[n]!, tone = toneOf(s);
        return (
          <button key={s.id} type="button" aria-pressed={chosen === s.id} aria-label={label(s)} onClick={() => choose(s)}
            className={`sd ${GROUP[s.rating.level]} ${chosen === s.id ? "on " : ""}${dim(s) ? "dim " : ""}p${p.side ? SIDE[p.side] : p.x > NARROW.width / 2 ? "L" : "R"} ${w.side ? SIDE[w.side] : w.x > WIDE.width / 2 ? "L no" : "R no"}${all || !p.side ? " np" : ""}${p.fold ? " fo" : ""}`}
            style={{ "--x": at(w.x, WIDE.width), "--y": at(w.y, WIDE.height), "--a": at(p.x, NARROW.width), "--b": at(p.y, NARROW.height), "--q": `${w.shift}px`, "--r": `${p.shift}px`, "--u": `${w.off}px`, "--v": `${p.off}px`, "--f": `${p.fold}px`, "--dx": `${Math.round(Math.cos(n * 2.4) * 260 + WIDE.width * 0.62 - w.x)}px`, "--dy": `${Math.round(Math.sin(n * 2.4) * 130 + WIDE.height * 0.46 - w.y)}px` } as CSSProperties}>
            <i className={`k${KINDS.indexOf(s.kind)}${tone === "critical" ? " cr" : ""}`} style={s.rating.needs_proof ? { border: `4px solid ${TONES[tone]}`, background: "#1B2436" } : { background: TONES[tone] }} /><span>{s.name}</span>
          </button>
        );
      })}
      {far && near && <button type="button" className="grp" aria-label={`${grouped.length} more low priority signals. Go to them in the list`} title="See them in the list" onClick={toLow} style={{ "--x": at(far.x, WIDE.width), "--y": at(far.y, WIDE.height), "--a": at(near.x, NARROW.width), "--b": at(near.y, NARROW.height) } as CSSProperties}>{grouped.length}</button>}
    </div>
  );
}

function Field({ id, c, rules }: { id: "cl" | "cp1"; c: Shape; rules: RatingRules }) {
  const { left, top, right, bottom } = c.box, { look, watch, act } = chartLines(rules, c), wide = id === "cl";
  const corner = `M${look} -5V${act - 22}Q${look} ${act} ${look + 22} ${act}H${right + 9}V-5Z`;
  return (
    <svg className={id} viewBox={`0 0 ${c.width} ${c.height}`} aria-hidden="true">
      <defs><linearGradient id={`d${id}`} x1="0" y1="1" x2="1" y2="0"><stop offset=".25" stopColor="#1A2331" /><stop offset="1" stopColor="#2C3A54" /></linearGradient>
        <linearGradient id={`o${id}`} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#8FA2E6" stopOpacity=".14" /><stop offset="1" stopColor="#8FA2E6" stopOpacity=".42" /></linearGradient>
        <clipPath id={`k${id}`}><rect x={left} y={top} width={right - left} height={bottom - top} rx="20" /></clipPath></defs>
      <g clipPath={`url(#k${id})`}><rect x={left} y={top} width={right - left} height={bottom - top} fill={`url(#d${id})`} />
        {[watch, look].map((x) => <rect key={x} x={x} y={top} width={right - x} height={bottom - top} fill="#8FA2E6" fillOpacity=".09" />)}
        <path d={corner} fill="#1B2436" /><path d={corner} fill={`url(#o${id})`} stroke="#F3F1E8" strokeWidth="2" /></g>
      <text x={right - 20} y={wide ? 50 : 25} textAnchor="end" className="gt">Act now</text><text x={right - 14} y={bottom - (wide ? 16 : 12)} textAnchor="end" className="zt">Look closer</text>
      <text x={watch + (wide ? 11 : 8)} y={bottom - (wide ? 16 : 40)} className="zt">Watch</text><text x={left + 14} y={bottom - (wide ? 16 : 12)} className="zt">Low priority</text>
      <text x={left + 6} y={c.height - (wide ? 8 : 6)} className="ax">{wide ? "Little gain for the work" : "Lower"}</text><text x={right - 6} y={c.height - (wide ? 8 : 6)} textAnchor="end" className="ax">Big gain for the work →</text>
      <text transform={`translate(${left - 12} ${bottom - 6}) rotate(-90)`} className="ax">{wide ? "Smaller need" : "Smaller"}</text><text transform={`translate(${left - 12} ${top + 6}) rotate(-90)`} textAnchor="end" className="ax">Bigger need →</text>
    </svg>
  );
}

function OnRadar({ s, name, rules, areas, themes, chances, open }: { s: Judged; name: string; rules: RatingRules; areas: Area[]; themes: Props["themes"]; chances: Props["chances"]; open: () => void }) {
  const theme = themes.find((t) => t.id === s.themes[0]), chance = theme && chances[theme.id];
  const order = Object.fromEntries(areas.map((a) => [a.id, a.sort_order]));
  /** Where a theme sits on this small radar, whose middle is at cx, 148. */
  const spot = (t: Props["themes"][number], cx: number) => { const c = chances[t.id]; if (!c?.enough) return null; const p = point(angle(order[t.area_id]!, t.place), Math.min(132, Math.max(12, 76 + (50 - c.percent) * 1.6))); return { x: p.x - 400 + cx, y: p.y - 52 }; };
  const small = (cx: number) => (
    <g>{([[140, "#CFD7E0"], [92, "#E4E9EE"], [60, "#FAFBFC"]] as const).map(([r, c]) => <circle key={r} cx={cx} cy="148" r={r} fill={c} />)}
      {([[5, -143.9, 127.1, 67.6, "people"], [122.1, 76.3, -122.1, 76.3, "business"], [-127.1, 67.6, -5, -143.9, "technology"]] as const).map(([x, y, a, b, area]) => <path key={area} d={`M${cx + x} ${148 + y}A144 144 0 0 1 ${cx + a} ${148 + b}`} fill="none" stroke={AREA[area]} strokeWidth="4" />)}
      {themes.map((t) => { const p = spot(t, cx); return p && <g key={t.id}><circle cx={p.x} cy={p.y} r="8" fill={AREA[t.area_id]} opacity={t === theme ? 1 : 0.3} /><circle cx={p.x} cy={p.y} r="14" fill="none" stroke="#141B26" strokeWidth="3" opacity={t === theme ? 1 : 0} /></g>; })}</g>
  );
  const lit = theme && spot(theme, 690);
  return (
    <section id="s2" className="s2">
      <h2><span className="k">2</span>On the radar</h2><p className="in">The bigger change this signal belongs to</p>
      <div className="b2">
        <svg viewBox="0 0 1216 296" className="r2" aria-hidden="true">{lit && <path d={`M440 148C510 148 ${lit.x - 120} ${lit.y} ${lit.x - 15} ${lit.y}`} fill="none" stroke={AREA[theme.area_id]} strokeWidth="2.5" />}{small(690)}</svg>
        <div className="c2" aria-live="polite"><p className="mu sm">The signal you chose</p><h3>{s.name}</h3><p>{s.fact}</p>
          <p className="big tn1"><Mark kind={s.kind} tone={toneOf(s)} light />{name === rules.words[s.kind].top && s.kind !== "rule" ? name : `${rules.words[s.kind].name}: ${name}`}</p>
          <p className="mu sm" style={{ margin: "0 0 12px" }}>{rules.words[s.rating.level].means}</p>
          <dl className="sc2"><div><dt>RICE score</dt><dd>{shown(s.rating.rice, 2)}</dd></div><div><dt>Need score</dt><dd>{shown(s.rating.need_score)} out of 10</dd></div></dl><p className="mu sm">The need behind it: {s.rating.need_name}.</p></div>
        <svg viewBox="0 0 296 296" className="r2p" aria-hidden="true">{small(148)}</svg>
        <div className="t2"><p className="mu sm">Its theme</p>{theme ? <><h3>{theme.short_name}</h3><p>{chance?.enough ? `${ringOf({ percent: chance.percent } as Parameters<typeof ringOf>[0])}. We give this theme’s prediction ${aChance(chance.percent)} of coming true.` : `Too early to say. It has ${chance?.independent ?? 0} of the 5 signals it needs, so it has no dot on the radar yet.`}</p></> : <p>This signal belongs to no theme yet.</p>}</div>
      </div>
      <p className="lk"><button type="button" className="ln" onClick={open}>Open this signal</button></p>
    </section>
  );
}

function Row({ s, saving, open, chosen, role, rules, sample, theme, all, label, toggle }: { s: Signal; saving: Saving; open: boolean; chosen: boolean; role: Reader | ""; rules: RatingRules; sample: boolean; theme: Props["themes"][number] | undefined; all: boolean; label: string; toggle: () => void }) {
  const action = role && s.actions[role];
  const judged = isJudged(s) ? s : null;
  return (
    <article className={`rw${chosen ? " sel" : ""} sva`} id={s.id}>
      <div className="rl1"><button type="button" className="rh" aria-expanded={open} onClick={toggle}><span><strong>{s.name}</strong><small>{s.fact.replace(/\.$/, "")}{s.updated ? ". Updated this month" : s.fresh && all ? ". New this month" : ""}{judged?.rating.needs_proof ? ". Needs proof" : ""}{s.provisional ? ". Provisional" : ""}</small></span>
        <span className="kt2">{judged && <span className="kc"><Mark kind={judged.kind} tone={toneOf(judged)} light />{judged.rating.level === "act_now" && judged.kind !== "rule" && toneOf(judged) !== "act_now" ? rules.words[judged.kind].top : rules.words[judged.kind].name}</span>}
          {theme && <span className="thm1"><i style={{ background: AREA[theme.area_id] }} /><span>{theme.short_name}</span></span>}</span><span className="pm" aria-hidden="true">{open ? "–" : "+"}</span></button><SaveButton s={s} saving={saving} /></div>
      <SaveLine s={s} saving={saving} />
      {role && action && <p style={{ paddingBottom: 18 }}><strong>{ROLES.find(([id]) => id === role)![2]}:</strong> {action}</p>}
      {open && (
        <div className="bd">
          <div>
            <div><h4>What happened</h4><p><strong>{s.title}.</strong> {s.what}</p></div>
            {!role && Object.keys(s.actions).length > 0 && <div><h4>What you could do</h4>{ROLES.map(([id, name]) => s.actions[id] && <p key={id} style={{ marginTop: 6 }}><strong>{name}s:</strong> {s.actions[id]}</p>)}</div>}
            {(s.type || s.functions.length > 0) && <div className="tg2">{s.type && <div><strong>{s.type}</strong><span>{TYPES[s.type]}</span></div>}{s.functions.map((f) => <div key={f}><strong>{f}</strong><span>{FUNCTIONS[f] ?? "The part of a company it touches."}</span></div>)}</div>}
            <div className="ev2"><h4>Evidence</h4>
              <div><strong className="evf">For</strong>{s.for.map((p, n) => <p key={n}>{p.publisher}{p.date && `, ${fullDate(p.date)}`}</p>)}{!s.for.length && <p>None recorded yet.</p>}
                {[...new Set(s.for.flatMap((p) => p.url ?? []))].map((url, n, urls) => <Outside key={url} className="ln" href={url}>{urls.length > 1 ? `Read source ${n + 1}` : "Read the source"}</Outside>)}</div>
              <div><strong className="evf">Against</strong>{s.against.map((p, n) => <p key={n}>{p.text.replace(/[.]$/, "")}. {p.publisher}{p.date && `, ${fullDate(p.date)}`}</p>)}{!s.against.length && <p>{s.caution ? `${s.caution.replace(/[.]$/, "")}.` : "None recorded yet."}</p>}</div></div>
            <p className="sm mu">{s.industries.length > 0 && `Industry: ${s.industries.join(", ")}. `}{s.regions.length > 0 && `Region: ${s.regions.join(", ")}. `}{s.reviewed ? "Reviewed by a person." : "Not yet reviewed by a person."}</p>
          </div>
          <div className="cr2">{judged ? <Scored s={judged} label={label} rules={rules} sample={sample} /> : <><h4>Not judged yet</h4><p>We have not scored this signal, so it has no dot on the chart. It gets a score when there is evidence to judge.</p></>}</div>
        </div>
      )}
    </article>
  );
}

function Scored({ s, label, rules, sample }: { s: Judged; label: string; rules: RatingRules; sample: boolean }) {
  const r = s.rating;
  const parts: [string, number, number, string][] = [
    ["Reach: who it touches", rules.reach.indexOf(r.reach) + 1, rules.reach.length, r.reach_reason], ["Impact: what it changes", rules.impact.indexOf(r.impact) + 1, rules.impact.length, r.impact_reason],
    ["Confidence: how well proven", r.proof, rules.confidence.length - 1, rules.words.confidence[r.proof]!], ["Effort: the first useful step", rules.effort.indexOf(r.effort) + 1, rules.effort.length, `${r.effort_reason} Less effort gives a higher score.`],
  ];
  const most = (Math.max(...rules.reach) * Math.max(...rules.impact)) / Math.min(...rules.effort);
  return (
    <>
      <h4>{label}: how it scored</h4>
      <div className="rs"><strong>RICE score</strong><b>{shown(r.rice, 2)}</b></div>
      <small>Reach × impact × confidence ÷ effort: {r.reach} × {r.impact} × {r.confidence}% ÷ {r.effort}. The highest possible is {most}.</small>
      {parts.map(([name, level, of, words]) => <div key={name}><div className="r1"><strong>{name}</strong><span className="dts" role="img" aria-label={`${level} out of ${of}`}>{Array.from({ length: of }, (_, n) => <i key={n} className={n < level ? "f" : ""} />)}</span></div><small>{words}</small></div>)}
      <div className="rs"><strong>Need score</strong><b>{shown(r.need_score)}</b></div>
      <small>Out of 10. How much this need matters, how poorly it is met today, and how big its market is. The need: {r.need_name}.</small>
      <small>{r.need_priority > 0 ? `${shown(r.need_evidence)} from the evidence. Plus ${shown(r.need_priority)}, added because this radar focuses on enterprise, consulting and software work.` : "All of it comes from the evidence. No priority points were added."}</small>
      {r.held_reason && <small><strong>Held at Look closer:</strong> {r.held_reason}.</small>}
      {r.override_reason && <small><strong>Lowered by a person:</strong> {r.override_reason}.</small>}
      {sample && <p className="sm mu">Sample scores, to be tested on January’s signals.</p>}
      {s.points !== null && <div className="vs"><strong>Value score</strong><small>How much benefit has been proven so far: {shown(s.points, 0)} out of 100.</small></div>}
    </>
  );
}
