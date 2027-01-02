import type { Metadata } from "next";
import Link from "next/link";
import { Outside } from "../../components/marks.tsx";
import { Clouds } from "../../components/clouds.tsx";
import { Foot, Header } from "../../components/shell.tsx";
import { Sky } from "../../components/sky.tsx";
import { FollowScroll, Trail } from "../../components/trail.tsx";
import { Radar } from "../../components/radar.tsx";
import { Takeaways } from "../../components/takeaways.tsx";
import { getSignals } from "../../lib/read-signals.ts";
import { byImportance, isJudged, type Judged } from "../../lib/signals.ts";
import { ringOf, type Move } from "../../lib/radar.ts";
import { getRadar } from "../../lib/read-radar.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import { count, monthYear } from "../../lib/words.ts";
import "../omr.css";
import "./radar.css";
import "../extra.css";

export const metadata: Metadata = { title: { absolute: "On My Radar" } };

const INK = { people: "#B8541C", business: "#3F56A6", technology: "#1E8562" } as const;
/** A company's moves stay together, in the order its first one has. */
const together = (moves: Move[]) => [...new Set(moves.map((m) => m.company))].flatMap((c) => moves.filter((m) => m.company === c));
const SIDES: [Move["side"], string][] = [["services", "Professional services"], ["crm", "Salesforce and rivals"]];

export default async function RadarPage({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  await requireOwner();
  const { role } = await searchParams;
  const [data, all] = await Promise.all([getRadar(), getSignals()]);
  const header = <Header here="/radar" />;
  if (!data) return <div className="omr on-radar"><div className="pg"><main><section className="op a1 a2 a3 a4 a5 end">{header}<p className="w">No theme has been added yet.</p></section></main></div></div>;

  const { themes, areas, moves } = data;
  const byId = new Map(themes.map((t) => [t.id, t]));
  const early = themes.filter((t) => !t.outlooks.at(-1)?.enough);
  // The strongest signal of each theme, then the next strongest, until there are six. Shown business first, as in the design.
  const fresh = (all?.signals ?? []).filter((s) => s.fresh).filter(isJudged).sort(byImportance);
  const firsts = fresh.filter((s, i) => fresh.findIndex((x) => x.themes[0] === s.themes[0]) === i);
  const place = (s: Judged) => { const t = byId.get(s.themes[0] ?? ""); return t ? ["business", "technology", "people"].indexOf(t.area_id) * 10 + t.place : 99; };
  const signals = [...firsts, ...fresh.filter((s) => !firsts.includes(s))].slice(0, 6).sort((a, b) => place(a) - place(b));
  const firstMonth = themes.map((t) => t.starts_on).sort()[0]!;
  const short = (text: string) => text.split(/(?<=[.!?])\s+/).slice(0, 2).join(" ");

  return (
    <div className="omr on-radar"><div className="pg">
      <main>
        <Radar data={data} header={header} sky={<Sky of="radar" />} />
        <Clouds line />

        {early.length > 0 && (
          <section className="w" id="new" style={{ paddingTop: 0 }}>
            <Trail high={40} /><h2 className="cn">{count(early.length)} {early.length === 1 ? "change is" : "changes are"} too new to place. What do you think?</h2>
            <Trail kind="y" to={early.length} high={110} />
            <div className="nq">{early.map((t) => (
              <div key={t.id} className="nw" style={{ borderColor: INK[t.area_id] }}><p className="ar"><i className="ds" style={{ borderColor: INK[t.area_id] }} />{t.short_name}</p><p className="sf q">{t.reader_question}</p><p className="mu sm">Too early to say: {t.outlooks.at(-1)?.independent ?? 0} of the {data.needed} signals it needs.</p></div>
            ))}</div>
          </section>
        )}

        <section className="w" id="how">
          <Trail kind="m" to={early.length || 1} high={90} /><p className="cn">How does a signal move a dot?</p><Trail high={56} />
          <details className="hs">
            <summary><strong className="sf">How the radar works</strong><span className="hr" id="hr"><span><Collect />Collect signals</span><b aria-hidden="true">→</b><span><MoveDots />Move the dots</span><b aria-hidden="true">→</b><span><Decide />Decide what to do</span></span><em>Show me how</em></summary>
            <div className="h3s"><p>A signal is one thing that happened or was measured, such as a product launch or a study. <Link href="/signals" prefetch={false}>See the signals</Link></p>
              <p>A signal that supports our prediction moves its theme closer to the centre. One that goes against it moves the theme out.</p>
              <p>Read the takeaway for your role, then <Link href="/ideas" prefetch={false}>choose an idea</Link> or <Link href="/skills" prefetch={false}>a skill to learn</Link>.</p>
              <p className="al mu">The themes are not fixed. New ones join and old ones leave as the evidence changes.</p></div>
          </details>
        </section>

        <Clouds up line />
        <section className="tks dk sec" id="tk"><Sky of="radar" part={1} />
          <svg className="rgs" viewBox="0 0 860 860" aria-hidden="true">{[110, 190, 270, 350, 429].map((r) => <circle key={r} cx="430" cy="430" r={r} fill="none" stroke="#2B3645" />)}</svg>
          <div className="w"><Trail high={40} /><p className="cn">So what should you do about it?</p><h2>Takeaways</h2><p className="in">One thing to do this month, by role</p><Takeaways takeaways={data.takeaways} first={role} /></div>
        </section>
        <Clouds line />

        {signals.length > 0 && (
          <section className="w sec" style={{ paddingBottom: 0 }}>
            <Trail high={40} /><p className="cn">Here is the evidence behind it.</p><h2>Signals this month</h2><p className="in">The strongest news and proof we found</p>
            {all!.month <= firstMonth && <details className="xp"><summary>Why does this not move the dots?</summary><p>All of this happened in {monthYear(all!.month)}. We knew it before we set the first chances, so it does not move a dot.</p></details>}
            <Trail kind="y" to={Math.min(signals.length, 3)} high={100} />
            <div className="g3">{signals.map((s) => {
              const theme = byId.get(s.themes[0] ?? ""), from = s.for[0];
              return (
                <article key={s.id} className="cd">{theme && <p className="ar"><i style={{ background: INK[theme.area_id] }} />{theme.short_name}</p>}<h3><Link href={`/signals?signal=${s.id}`} prefetch={false} style={{ textDecoration: "none" }}>{s.name}</Link></h3><p className="hl">{s.fact}</p><p className="sm mu">{short(s.what)}</p>
                  {from && <p className="sr sm">{from.url ? <Outside href={from.url}>{from.publisher}</Outside> : <Link href={`/signals?signal=${s.id}`} prefetch={false}>{from.publisher}</Link>}</p>}</article>
              );
            })}</div>
            <p className="mid"><Link className="bt" href="/signals" prefetch={false}>See all signals</Link></p>
          </section>
        )}

        <section className="w sec">
          {moves.length > 0 && <>
            <Trail high={140} /><p className="cn">And here is who is acting on it.</p><h2>Market moves</h2><p className="in">What consulting and CRM firms changed</p>
            <Trail kind="y" to={2} high={100} />
            <div className="mv">{SIDES.map(([side, name]) => <div key={side} className="cd"><h3>{name}</h3><ul>{together(moves.filter((m) => m.side === side)).map((m) => <li key={m.id}><p className="mu">{m.company}</p><p className="f">{m.what}</p><p>{m.why}</p><Outside className="ln sm mu" href={m.url}>{m.publisher}, {m.date_words}</Outside></li>)}</ul></div>)}</div>
          </>}
          <details style={{ marginTop: 40 }}><summary>Read the radar as a table</summary>
            <div style={{ overflowX: "auto" }} tabIndex={0} role="region" aria-label="The radar as a table"><table style={{ minWidth: 720 }}>
              <thead><tr><th scope="col">Theme</th><th scope="col">Area</th><th scope="col">Chance today</th><th scope="col">What we expect</th></tr></thead>
              <tbody>{areas.flatMap((a) => themes.filter((t) => t.area_id === a.id).map((t) => { const o = t.outlooks.at(-1); return <tr key={t.id}><td>{t.name}</td><td>{a.name}</td><td>{o?.enough ? `${ringOf(o)}, ${o.percent}%` : "Too early to say"}</td><td>{t.in_plain_words}</td></tr>; }))}</tbody>
            </table></div>
          </details>
        </section>
      </main>
      <FollowScroll rising=".nw,.hs,.tkg,.g3 .cd,.mv .cd,.sec h2,.rt" />
      <Foot />
    </div></div>
  );
}

const Collect = () => <svg viewBox="0 0 300 150" aria-hidden="true">{([[10, 14, "#B8541C"], [110, 52, "#3F56A6"], [28, 92, "#1E8562"], [196, 16, "#1E8562"], [196, 98, "#B8541C"]] as const).map(([x, y, c]) => <g key={`${x} ${y}`}><rect x={x} y={y} width="92" height="26" rx="8" fill="none" stroke="#141B26" strokeWidth="1.5" /><circle cx={x + 15} cy={y + 13} r="5" fill={c} /><path d={`M${x + 28} ${y + 13}h50`} stroke="#7C8798" strokeWidth="3" /></g>)}</svg>;
const MoveDots = () => <svg viewBox="0 0 300 150" aria-hidden="true"><circle cx="150" cy="75" r="72" fill="#0F151C" /><circle cx="150" cy="75" r="46" fill="#27303B" /><circle cx="150" cy="75" r="26" fill="#4A5563" /><circle cx="202" cy="45" r="9" fill="none" stroke="#7086F2" strokeWidth="2" strokeDasharray="3 3" /><path d="M193 50L169 64" stroke="#7086F2" strokeWidth="2" /><path d="M176 54l-8 11 13 0z" fill="#7086F2" /><circle cx="158" cy="71" r="9" fill="#7086F2" /></svg>;
const Decide = () => <svg viewBox="0 0 300 150" aria-hidden="true"><rect x="60" y="22" width="180" height="106" rx="14" fill="#10161F" /><path d="M84 54h120M84 74h84" stroke="#F3F1E8" strokeWidth="6" strokeLinecap="round" /><path d="M84 104h34" stroke="#5CC09B" strokeWidth="6" strokeLinecap="round" /></svg>;
