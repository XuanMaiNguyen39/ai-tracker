import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clouds, Foot, Header, Sky } from "../../../components/shell.tsx";
import { ThemeTop } from "../../../components/theme.tsx";
import { Outside } from "../../../components/marks.tsx";
import { getRadar } from "../../../lib/read-radar.ts";
import { getTheme } from "../../../lib/read-theme.ts";
import { requireOwner } from "../../../lib/require-owner.ts";
import { chart, KIND, longest, PROOF, record, shown, type Check, type Fact, type Measure, type Point, type ThemePage } from "../../../lib/themes.ts";
import { fullDate, monthYear } from "../../../lib/words.ts";
import "../../omr.css";
import "./theme.css";

export const metadata: Metadata = { title: { absolute: "Theme | On My Radar" } };
const NUMBER = ["No", "One", "Two", "Three", "Four", "Five"];

export default async function Theme({ params }: { params: Promise<{ id: string }> }) {
  await requireOwner();
  const { id } = await params;
  const [t, radar] = await Promise.all([getTheme(id), getRadar()]);
  if (!t || !radar) notFound();
  const early = !t.chances.length, story = t.story;
  const missing = t.needed - t.independent;
  const kinds = new Set(t.examples.map((e) => e.kind));
  const none = [!kinds.has("company") && "company", !kinds.has("competitor") && "competitor", !kinds.has("free") && "free tool"].filter(Boolean);
  const open = t.checks.filter((c) => !c.answer), answered = t.checks.filter((c) => c.answer);
  return (
    <div className="omr theme" style={{ "--tone": `var(--${t.area.id}-ink)` } as React.CSSProperties}>
      <main>
        <ThemeTop theme={{ short_name: t.short_name, meaning: t.meaning, plain: t.plain, area: t.area, place: t.place, chances: t.chances, independent: t.independent, needed: t.needed, change: t.change }} use={story?.use_level ?? "Not set yet"} areas={radar.areas} header={<><Sky seed={23} /><Header here="/themes" /></>} />
        <Clouds />

        <Part title="The prediction" under="What has to happen, and who decides">
          <p className="large sf">{t.wording}</p>
          <dl className="facts wide">
            <div><dt>Decided by</dt><dd>{t.deciding_reading === t.decided_by ? "" : `${t.deciding_reading}. `}{t.decided_by}. We check it on {fullDate(t.ends_on)}.</dd></div>
            <div><dt>How widely used</dt><dd><strong>{story?.use_level ?? "Not set yet"}</strong><br />{story?.use_words}{story?.use_sources?.map((s) => <span key={s.url}> <Outside href={s.url}>{s.name}</Outside></span>)}
              <details><summary>What the four levels are</summary><p>Emerging, In use, Spreading, Common. A theme takes the highest level that two independent sources support. It is separate from the chance.</p></details></dd></div>
            {early ? <div><dt>Joined</dt><dd>{monthYear(t.joined)}. {t.joined_because}</dd></div>
              : <div><dt>This month</dt><dd>{t.change === null ? "First issue, nothing to compare yet." : t.change === 0 ? "No change." : `${t.change > 0 ? "Up" : "Down"} ${Math.abs(t.change)} ${Math.abs(t.change) === 1 ? "point" : "points"}, from ${t.chances.at(-1)!.percent - t.change}% to ${t.chances.at(-1)!.percent}%.`}</dd></div>}
          </dl>
        </Part>

        {!early && <Part title="Chance over time" under={t.chances.length === 1 ? "One point today, and a new one every month" : "One point for each month"}><Chart points={t.chances} ends={t.ends_on} /></Part>}

        <Part title="Why it matters" under="What changes if this happens"><p className="large sf">{story?.why_it_matters ?? "Not written yet."}</p></Part>

        <Part title="For and against" under="Signals that point each way">
          <div className="two"><Facts title="For" says="Makes the prediction more likely." facts={t.for} /><Facts title="Against" says="Makes it less likely." facts={t.against} /></div>
          <p className="note">{early ? "Not every signal here counts towards the five." : [...t.for, ...t.against].some((f) => f.points) ? "The points show how far each new signal would move the chance on its own. Older facts were known when we set the first chance, so they move nothing." : "No signal has moved the chance yet. From the first monthly update, each new one shows how far it moved it."}</p>
        </Part>

        <Part title="The numbers" under="What was measured, and its limits">{t.measures.length ? <div className="two">{t.measures.map((m) => <Number key={m.id} m={m} />)}</div> : <p>No number is good enough to show yet.</p>}</Part>

        <Part title="Who is doing it" under="Companies, competitors and free tools">
          {t.examples.length > 0 && <div className="examples">{t.examples.map((e) => (
            <article className="box" key={e.id}><p className="kind">{KIND[e.kind]}</p><h3>{e.name}</h3><p>{e.what}</p><p className="source"><Outside href={e.source_url}>{e.source_name}</Outside>, {e.source_date}</p>
              <p className="proof"><span aria-hidden="true">{[1, 2, 3, 4].map((n) => <i key={n} data-full={n <= e.proof || undefined} />)}</span>Proof {e.proof} of 4: {PROOF[e.proof]}</p></article>))}</div>}
          <p className="note">{none.length > 0 && `No ${none.join(" or ")} example found yet. `}Proof 1 means the company says so about itself. Proof 4 is an independent study, audited figures or an official decision.</p>
        </Part>

        <Part title="Skills it calls for" under="One of each, with a first step">
          <div className="two">{([["Human skill", t.human], ["Technical skill", t.technical]] as const).map(([kind, s]) => <article className="box" key={kind}><p className="kind">{kind}</p>{s ? <><h3>{s.name}</h3><p>{s.step}</p></> : <p>No signal links one to this theme yet.</p>}</article>)}</div>
          <p className="all-skills"><Link href="/skills" prefetch={false}>See all skills</Link></p>
        </Part>

        <Clouds up />
        <section className="dark-part"><Sky seed={7} /><div className="w">
          <h2>What would change our mind</h2><p className="under-title">Where we could be wrong</p>
          <p className="large sf">{early && missing > 0 && `We cannot say yet. ${NUMBER[missing] ?? missing} more independent ${missing === 1 ? "signal" : "signals"} would let us give a first chance. `}{story?.change_our_mind}</p>
          {(open.length > 0 || answered.length > 0) && <div className="checks">
            {open.map((c) => <div key={c.id}><p className="kind">Next check</p><h3>{c.question}</h3><p>By {fullDate(c.due_on)}. We give it a {Math.round(c.forecast * 100)}% chance.</p></div>)}
            {answered.map((c) => <div key={c.id}><p className="kind">Answered: {c.answer === "void" ? "could not be decided" : c.answer}</p><h3>{c.question}</h3><p>We gave it a {Math.round(c.forecast * 100)}% chance. {c.what_happened}</p></div>)}
            <p className="kind">{ourRecord(t.checks)}</p>
          </div>}
        </div></section>
      </main>
      <Foot />
    </div>
  );
}

function ourRecord(checks: Check[]) {
  const r = record(checks);
  return r ? `Average error over ${r.answered} answered ${r.answered === 1 ? "check" : "checks"}: ${r.error.toFixed(2)}. Zero is perfect, and always guessing 50% gives 0.25.` : "No check answered yet, so we have no record to show.";
}

const Part = ({ title, under, children }: { title: string; under: string; children: React.ReactNode }) => <section className="w part"><h2>{title}</h2><p className="under-title">{under}</p>{children}</section>;

const Facts = ({ title, says, facts }: { title: string; says: string; facts: Fact[] }) => (
  <article className="box"><h3>{title}</h3><p className="kind">{says}</p>
    {facts.length ? <ul>{facts.map((f) => <li key={f.id}><p>{f.finding}</p><p className="source">{f.source_url ? <Outside href={f.source_url}>{f.source_name}</Outside> : f.source_name}, {f.source_date}{f.points !== null && <strong>{f.points === 0 ? "Under one point" : `${f.points > 0 ? "Up" : "Down"} ${Math.abs(f.points)} ${Math.abs(f.points) === 1 ? "point" : "points"}`}</strong>}</p></li>)}</ul> : <p>None recorded yet.</p>}
  </article>
);

function Number({ m }: { m: Measure }) {
  const top = longest(m), margins = [...new Set(m.readings.map((r) => r.margin))];
  const links = [...new Map(m.readings.map((r) => [r.url, r.label]))];
  const periods = [...new Set(m.readings.map((r) => r.period))];
  return (
    <article className="box"><h3>{m.title}</h3>
      <div className="bars">{m.readings.map((r) => <div key={`${r.read_on}${r.label}`}><span>{r.label || r.period}</span><i><b style={{ width: `${(r.value / top) * 100}%` }} /></i><strong className="sf">{shown(r.value, m.unit)}</strong></div>)}
        {m.line !== null && <div className="predicted"><span>Our line</span><i><b style={{ width: `${(m.line / top) * 100}%` }} /></i><strong className="sf">{shown(m.line, m.unit)}</strong></div>}</div>
      <dl className="facts">
        <div><dt>Who</dt><dd>{m.who_is_measured}</dd></div>
        <div><dt>When</dt><dd>{periods.length < 3 ? periods.join(" and ") : `${periods[0]} to ${periods.at(-1)}`}</dd></div>
        <div><dt>Source</dt><dd>{links.length === 1 ? <Outside href={links[0]![0]}>{m.source_name}</Outside> : <>{m.source_name}: {links.map(([url, label], n) => <span key={url}>{n > 0 && ", "}<Outside href={url}>{label}</Outside></span>)}</>}</dd></div>
        <div><dt>Weak point</dt><dd>{m.weak_point}.{m.is_survey && (margins.every((x) => x === null) ? " No margin of error is given." : ` The margin of error is about ${margins.filter((x) => x !== null).join(" to ")} points either way.`)}</dd></div>
      </dl>
    </article>
  );
}

function Chart({ points, ends }: { points: Point[]; ends: string }) {
  const last = points.at(-1)!, ranged = points.some((p) => p.low !== p.high);
  const says = `${points.length === 1 ? "One point so far" : `${points.length} points`}: ${points.map((p) => `${p.percent}% on ${fullDate(p.on)}`).join(", ")}. It is decided on ${fullDate(ends)}.`;
  const draw = (phone: boolean) => {
    const box = phone ? { x: 20, wide: 292, unit: 2.3, width: 340, height: 300, words: 14, big: 24, left: 54, right: 288 } : { x: 120, wide: 970, unit: 2.6, width: 1180, height: 330, words: 16, big: 30, left: 180, right: 1066 };
    const { dots, end, y } = chart(points, ends, { left: box.left, right: box.right, top: 20, unit: box.unit });
    const now = dots.at(-1)!;
    return (
      <svg className={phone ? "on-phone" : "on-laptop"} viewBox={`0 0 ${box.width} ${box.height}`} role="img" aria-label={says}>
        {([["Likely", 100, 60, "#e6eaf4"], ["Uncertain", 60, 40, "#f0f2f7"], ["Unlikely", 40, 0, "#f8f9fb"]] as const).map(([name, high, low, fill]) => <g key={name}><rect x={box.x} y={y(high)} width={box.wide} height={y(low) - y(high)} fill={fill} /><text x={phone ? box.x + box.wide - 8 : box.x - 14} y={!phone ? (y(high) + y(low)) / 2 + 5 : end.y > (y(high) + y(low)) / 2 ? y(high) + 16 : y(low) - 7} textAnchor="end" fontSize={box.words} fill="#4a5464">{name}</text></g>)}
        <path d={`M${now.x + 20} ${now.y}H${end.x - 9}`} stroke="#7c8798" strokeWidth="2" strokeDasharray="3 7" strokeLinecap="round" />
        {dots.length > 1 && <path d={dots.map((d, n) => `${n ? "L" : "M"}${d.x} ${d.y}`).join("")} fill="none" stroke="var(--tone)" strokeWidth="3" />}
        {dots.map((d) => <g key={d.on}>{d.low !== d.high && <path d={`M${d.x} ${d.high_y}V${d.low_y}`} stroke="var(--tone)" strokeWidth="12" strokeOpacity=".25" strokeLinecap="round" />}<circle cx={d.x} cy={d.y} r={d === now ? 11 : 7} fill="var(--tone)" /></g>)}
        <text x={now.x + 22} y={now.y - 14} fontSize={box.big} className="sf" fill="#141b26">{last.percent}%</text>
        <circle cx={end.x} cy={end.y} r="9" fill="#fff" stroke="#141b26" strokeWidth="2.5" />
        <text x={dots[0]!.x - (phone ? 34 : 0)} y={box.height - 22} textAnchor={phone ? "start" : "middle"} fontSize={box.words} fill="#141b26">{fullDate(points[0]!.on)}</text><text x={box.x + box.wide} y={box.height - 22} textAnchor="end" fontSize={box.words} fill="#141b26">{fullDate(ends)}</text>
      </svg>
    );
  };
  return <div className="chart">{draw(false)}{draw(true)}<p className="note">{ranged && "The pale bar is the range. "}The dashed line only leads to the day it is decided. It is not a forecast.</p></div>;
}
