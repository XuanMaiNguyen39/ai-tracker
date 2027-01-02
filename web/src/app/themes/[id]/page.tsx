import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clouds } from "../../../components/clouds.tsx";
import { Foot, Header } from "../../../components/shell.tsx";
import { Sky } from "../../../components/sky.tsx";
import { ThemeTop } from "../../../components/theme.tsx";
import { Outside } from "../../../components/marks.tsx";
import { angle } from "../../../lib/radar.ts";
import { getRadar } from "../../../lib/read-radar.ts";
import { getTheme } from "../../../lib/read-theme.ts";
import { requireOwner } from "../../../lib/require-owner.ts";
import { aChance, chanceLine, chart, heading, KIND, longest, PROOF, radius, record, shown, SIDE, spot, type Check, type Fact, type Measure, type Point, type ThemePage } from "../../../lib/themes.ts";
import { fullDate, monthYear, shortDate } from "../../../lib/words.ts";
import "../../omr.css";
import "./theme.css";
import "../../extra.css";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  await requireOwner();
  const t = await getTheme((await params).id);
  return { title: { absolute: `${t?.short_name ?? "Theme"} | On My Radar` } };
}
const TONE: Record<string, string> = { people: "#B8541C", business: "#3F56A6", technology: "#1E8562" };
/** The owner asked for a shorter page on 2 January 2027. These older parts are kept, with their records, in case they are wanted again. */
const OLD_PARTS: boolean = false;
const NUMBER = ["No", "One", "Two", "Three", "Four", "Five"];

export default async function Theme({ params }: { params: Promise<{ id: string }> }) {
  await requireOwner();
  const { id } = await params;
  const [t, radar] = await Promise.all([getTheme(id), getRadar()]);
  if (!t || !radar) notFound();
  const early = !t.chances.length, story = t.story;
  const missing = t.needed - t.independent, words = t.case, now = t.chances.at(-1);
  const counted = [...t.for.map((f) => ({ ...f, side: SIDE.towards })), ...t.against.map((f) => ({ ...f, side: SIDE.against }))];
  const kinds = new Set(t.examples.map((e) => e.kind));
  const none = [!kinds.has("company") && "company", !kinds.has("competitor") && "competitor", !kinds.has("free") && "free tool"].filter(Boolean);
  const open = t.checks.filter((c) => !c.answer), answered = t.checks.filter((c) => c.answer);
  const tone = TONE[t.area.id]!;
  const others = radar.themes.filter((o) => o.id !== t.id && o.outlooks.at(-1)?.enough).map((o) => ({ id: o.id, area: o.area_id, ...spot(angle(radar.areas.find((a) => a.id === o.area_id)!.sort_order, o.place), radius(o.outlooks.at(-1)!.percent)) }));
  return (
    <div className="omr on-theme"><div className="pg">
      <main>
        <ThemeTop theme={{ short_name: t.short_name, meaning: t.meaning, area: t.area, place: t.place, chances: t.chances }} areas={radar.areas} others={others} sky={<Sky of={early ? "early" : "theme"} />} header={<Header here="/themes" />} />
        <Clouds from="#10161F" left={-300} />

        <div className="w why">
          <section><h2>Why this is a theme</h2><p className="big">{words?.why ?? story?.why_it_matters ?? "Not written yet."}</p></section>
          {words && <section><h2>Impact</h2><p className="big">{words.impact}</p></section>}
        </div>

        {words && <Part title="Evidence" under="Chosen to explain the theme. The signals we count are listed below.">
          <ul className="evd">{words.evidence.map((e) => <li key={e.text}><p className={`sd ${e.side}`}><i aria-hidden="true" />{SIDE[e.side]}</p><div><p>{e.text}</p><p className="sm mu"><Sources of={e.sources} date={e.date} /></p></div></li>)}</ul>
        </Part>}

        <section className="w tsec"><div className="prd dk">
          <h2>{heading(now?.percent ?? null)}</h2>
          <div className="g2">
            {words && <div><h3>Today</h3><p className="big">{words.today}</p><p className="sm mu"><Sources of={words.today_sources} date={words.today_date} /></p></div>}
            <div><h3>{now && now.percent < 40 ? "What we are testing" : "Our prediction"}</h3><p className="big">{words?.prediction ?? t.wording}</p></div>
          </div>
          <p className="cl sf">{now ? chanceLine(now.percent) : `Too early to give a chance. We have ${t.independent} of the ${t.needed} independent signals we need.`}</p>
          <p className="mu"><strong>Decided by:</strong> {words?.decided_by ?? t.decided_by}</p>
        </div></section>

        <section className="w tsec"><details className="how"><summary><h2>{early ? "What we have so far" : "How we got this chance"}</h2></summary>
          {now ? <>
            <p>{t.chances.length > 1 ? `It was ${now.percent - (t.change ?? 0)}% last month and is ${now.percent}% now.` : `We set ${now.percent}% on ${fullDate(now.on)}, from the evidence below. Nothing has moved it yet. New signals first move it in the next monthly update.`} {now.low === now.high ? "The range arrives with them." : `The range is ${now.low}% to ${now.high}%. It shows how far the chance could reasonably sit, and is not a statistical margin of error.`}</p>
            {t.chances.length > 1 && <Chart points={t.chances} ends={t.ends_on} tone={tone} />}
          </> : missing > 0 && <p>{NUMBER[missing] ?? missing} more independent {missing === 1 ? "signal" : "signals"} would let us give a first chance. Two readings from the same survey count as one.</p>}
          <h3>{early ? "What we have read" : "The signals we count"}</h3>
          <p className="mu sm">{early ? `Not every one counts towards the ${t.needed}. Only ${t.independent} ${t.independent === 1 ? "is" : "are"} independent and tell us about the prediction.` : "Direct evidence measures the prediction itself, so it weighs more than indirect evidence."}</p>
          {counted.length ? <ul className="cnt2">{counted.map((f) => <li key={f.id}><p>{f.finding}</p><p className="sm mu">{f.source_url ? <Outside href={f.source_url}>{f.source_name}, {f.source_date}</Outside> : `${f.source_name}, ${f.source_date}`}. {f.side}{!early && `. ${f.bearing === "direct" ? "Direct" : "Indirect"}`}{!early && f.points !== null && `. Moved it ${f.points > 0 ? "up" : "down"} ${Math.abs(f.points)} ${Math.abs(f.points) === 1 ? "point" : "points"}`}</p></li>)}</ul> : <p>None recorded yet.</p>}
          {!early && <>
            {t.measures.length > 0 && <><h3>The figures, and their limits</h3><div className="g2">{t.measures.map((m) => <Number key={m.id} m={m} tone={tone} />)}</div></>}
            {t.checks.length > 0 && <h3>Our check questions</h3>}
            {open.map((c) => <p key={c.id}><strong>{c.question}</strong> We find out by {fullDate(c.due_on)}, and give it {aChance(Math.round(c.forecast * 100))}.</p>)}
            {answered.map((c) => <p key={c.id}><strong>{c.question}</strong> Answered: {c.answer === "void" ? "could not be decided" : c.answer}. We gave it {aChance(Math.round(c.forecast * 100))}. {c.what_happened}</p>)}
            {t.checks.length > 0 && <p className="mu sm">{ourRecord(t.checks)}</p>}
          </>}
        </details></section>

        {OLD_PARTS && <>
          <Part title="How widely used" under="Separate from the chance"><dl className="fx">
            <div><dt>How widely used</dt><dd><strong>{story?.use_level ?? "Not set yet"}</strong><br />{story?.use_words}{story?.use_sources?.map((s) => <span key={s.url}> <Outside href={s.url}>{s.name}</Outside></span>)}
              <details className="xp" style={{ marginTop: 4 }}><summary>What the four levels are</summary><p>Emerging, In use, Spreading, Common. A theme takes the highest level that two independent sources support. It is separate from the chance.</p></details></dd></div>
          </dl></Part>
          {t.also.length > 0 && <Part title="Also new" under="Signals about this theme that point neither way"><Facts title="Also new" says="They cannot move the chance." facts={t.also} /></Part>}
        <Part title="Who is doing it" under="Companies, competitors and free tools">
          {t.examples.length > 0 && <div className={t.examples.length > 2 ? "g3" : "g2"}>{t.examples.map((e) => (
            <div className="cd" key={e.id}><p className="kd">{KIND[e.kind]}</p><h3>{e.name}</h3><p>{e.what}</p><p className="src"><Outside href={e.source_url}>{e.source_name}, {e.source_date}</Outside></p>
              <p className="pf"><span aria-hidden="true">{[1, 2, 3, 4].map((n) => <i key={n} className={n <= e.proof ? "f" : ""} />)}</span>Proof {e.proof} of 4: {PROOF[e.proof]}</p></div>))}</div>}
          <Note>{none.length > 0 && `No ${none.join(" or ")} example found yet. `}Proof 1 means the company says so about itself. Proof 4 is an independent study, audited figures or an official decision.</Note>
        </Part>
        <Part title="Skills it calls for" under="One of each, with a first step">
          <div className="g2">{([["Human skill", t.human], ["Technical skill", t.technical]] as const).map(([kind, s]) => <div className="cd" key={kind}><p className="kd">{kind}</p>{s ? <><h3>{s.name}</h3><p>{s.step}</p></> : <p>No signal links one to this theme yet.</p>}</div>)}</div>
          <p style={{ marginTop: 18 }}><Link className="ln" href="/skills" prefetch={false}>See all skills</Link></p>
        </Part>
          <Part title="What would change our mind" under="Where we could be wrong"><p className="big">{story?.change_our_mind}</p></Part>
        </>}
      </main>
      <Foot />
    </div></div>
  );
}

function ourRecord(checks: Check[]) {
  const r = record(checks);
  return r ? `Average error over ${r.answered} answered ${r.answered === 1 ? "check" : "checks"}: ${r.error.toFixed(2)}. Zero is perfect, and always guessing 50% gives 0.25.` : "No check answered yet, so we have no record to show.";
}

const Sources = ({ of, date }: { of: { name: string; url: string }[]; date: string }) => <>{of.map((s, n) => <span key={s.url}>{n > 0 && ", "}<Outside href={s.url}>{n ? s.name : `${s.name}, ${date}`}</Outside></span>)}</>;
const Part = ({ title, under, children }: { title: string; under: string; children: React.ReactNode }) => <section className="w tsec"><h2>{title}</h2><p className="in">{under}</p>{children}</section>;
const Note = ({ children }: { children: React.ReactNode }) => <p className="sm mu" style={{ marginTop: 18 }}>{children}</p>;

const Facts = ({ title, says, facts }: { title: string; says: string; facts: Fact[] }) => (
  <div className="cd ev"><h3>{title}</h3><p className="mu sm" style={{ marginBottom: 14 }}>{says}</p>
    {facts.length ? <ul>{facts.map((f) => <li key={f.id}><p>{f.finding}</p><p className="sm mu">{f.source_url ? <Outside href={f.source_url}>{f.source_name}, {f.source_date}</Outside> : `${f.source_name}, ${f.source_date}`}{f.points !== null && <strong>{" "}{f.points === 0 ? "Under one point" : `${f.points > 0 ? "Up" : "Down"} ${Math.abs(f.points)} ${Math.abs(f.points) === 1 ? "point" : "points"}`}</strong>}</p></li>)}</ul> : <p className="mu">None recorded yet.</p>}
  </div>
);

function Number({ m, tone }: { m: Measure; tone: string }) {
  const full = longest(m), margins = [...new Set(m.readings.map((r) => r.margin))], width = (value: number) => `${Math.round((value / full) * 100)}%`;
  const links = [...new Map(m.readings.map((r) => [r.url, r.label]))];
  const periods = [...new Set(m.readings.map((r) => r.period))];
  return (
    <div className="cd"><h3>{m.title}</h3>
      <div className="brs">{m.readings.map((r) => <div key={`${r.read_on}${r.label}`}><span>{r.label || r.period}</span><i><b style={{ width: width(r.value), background: tone }} /></i><strong className="sf">{shown(r.value, m.unit)}</strong></div>)}
        {m.line !== null && <div><span>We predict</span><i><b style={{ width: width(m.line), border: `2px dashed ${tone}` }} /></i><strong className="sf">{shown(m.line, m.unit)}</strong></div>}</div>
      <dl className="fx">
        <div><dt>Who</dt><dd>{m.who_is_measured}</dd></div>
        <div><dt>When</dt><dd>{periods.length < 3 ? periods.join(" and ") : `${periods[0]} to ${periods.at(-1)}`}</dd></div>
        <div><dt>Source</dt><dd>{links.length === 1 ? <Outside href={links[0]![0]}>{m.source_name}</Outside> : <>{m.source_name}: {links.map(([url, label], n) => <span key={url}>{n > 0 && ", "}<Outside href={url}>{label}</Outside></span>)}</>}</dd></div>
        <div><dt>Weak point</dt><dd>{m.weak_point}{m.is_survey && (margins.every((x) => x === null) ? ". No margin of error is given" : `. The margin of error is about ${margins.filter((x) => x !== null).join(" to ")} points either way`)}</dd></div>
      </dl>
    </div>
  );
}

const endDate = (d: string) => (d.endsWith("-12-31") ? `End of ${d.slice(0, 4)}` : shortDate(d));

function Chart({ points, ends, tone }: { points: Point[]; ends: string; tone: string }) {
  const last = points.at(-1)!, ranged = points.some((p) => p.low !== p.high);
  const says = `${points.length === 1 ? "One point so far" : `${points.length} points`}: ${points.map((p) => `${p.percent}% on ${fullDate(p.on)}`).join(", ")}. It is decided on ${fullDate(ends)}.`;
  const draw = (phone: boolean) => {
    const box = phone ? { x: 20, wide: 292, unit: 2.3, width: 340, height: 300, words: 14, big: 24, left: 54, right: 288 } : { x: 120, wide: 970, unit: 2.6, width: 1180, height: 330, words: 16, big: 30, left: 180, right: 1066 };
    const { dots, end, y } = chart(points, ends, { left: box.left, right: box.right, top: 20, unit: box.unit });
    const now = dots.at(-1)!;
    return (
      <svg className={phone ? "ph" : "nph"} style={{ width: "100%", height: "auto" }} viewBox={`0 0 ${box.width} ${box.height}`} role="img" aria-label={says}>
        {([["Likely", 100, 60, "#e6eaf4"], ["Uncertain", 60, 40, "#f0f2f7"], ["Unlikely", 40, 0, "#f8f9fb"]] as const).map(([name, high, low, fill]) => <g key={name}><rect x={box.x} y={y(high)} width={box.wide} height={y(low) - y(high)} fill={fill} /><text x={phone ? box.x + box.wide - 8 : box.x - 14} y={!phone ? (y(high) + y(low)) / 2 + 5 : end.y > (y(high) + y(low)) / 2 ? y(high) + 16 : y(low) - 7} textAnchor="end" fontSize={box.words} fill="#4a5464">{name}</text></g>)}
        <path d={`M${now.x + 20} ${now.y}H${end.x - 9}`} stroke="#7c8798" strokeWidth="2" strokeDasharray="3 7" strokeLinecap="round" />
        {dots.length > 1 && <path d={dots.map((d, n) => `${n ? "L" : "M"}${d.x} ${d.y}`).join("")} fill="none" stroke={tone} strokeWidth="3" />}
        {dots.map((d) => <g key={d.on}>{d.low !== d.high && <path d={`M${d.x} ${d.high_y}V${d.low_y}`} stroke={tone} strokeWidth="12" strokeOpacity=".25" strokeLinecap="round" />}<circle cx={d.x} cy={d.y} r={d === now ? 11 : 7} fill={tone} /></g>)}
        <text x={now.x + 22} y={now.y - 14} fontSize={box.big} className="sf" fill="#141b26">{last.percent}%</text>
        <circle cx={end.x} cy={end.y} r="9" fill="#fff" stroke="#141b26" strokeWidth="2.5" />
        <text x={dots[0]!.x - (phone ? 34 : 0)} y={box.height - 22} textAnchor={phone ? "start" : "middle"} fontSize={box.words} fill="#141b26">{shortDate(points[0]!.on)}</text><text x={box.x + box.wide} y={box.height - 22} textAnchor="end" fontSize={box.words} fill="#141b26">{endDate(ends)}</text>
      </svg>
    );
  };
  return <>{draw(false)}{draw(true)}<p className="sm mu" style={{ marginTop: 10 }}>{ranged && "The pale bar is the range. "}The dashed line only leads to the day it is decided. It is not a forecast.</p></>;
}
