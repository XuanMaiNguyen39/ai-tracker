import type { Metadata } from "next";
import Link from "next/link";
import { Outside } from "../../components/marks.tsx";
import { Clouds, Foot, Header, Thread } from "../../components/shell.tsx";
import { Radar } from "../../components/radar.tsx";
import { Takeaways } from "../../components/takeaways.tsx";
import { getSignals } from "../../lib/read-signals.ts";
import { byImportance, isJudged, toneOf } from "../../lib/signals.ts";
import { ringOf } from "../../lib/radar.ts";
import { getRadar } from "../../lib/read-radar.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import { count, fullDate, monthYear } from "../../lib/words.ts";
import "../omr.css";
import "./radar.css";

export const metadata: Metadata = { title: "On My Radar" };

export default async function RadarPage() {
  await requireOwner();
  const [data, all] = await Promise.all([getRadar(), getSignals()]);
  const header = <Header here="/radar" />;
  if (!data) return <div className="omr"><main><section className="op" data-scene="done">{header}<p className="w empty">No theme has been added yet.</p></section></main></div>;

  const { themes, takeaways, areas } = data;
  const signals = (all?.signals ?? []).filter((s) => s.fresh).filter(isJudged).sort(byImportance).slice(0, 3);
  const moves = (all?.signals ?? []).filter((s) => s.type === "Competitor move").slice(0, 6);
  const byId = new Map(themes.map((t) => [t.id, t]));
  const early = themes.filter((t) => !t.outlooks.at(-1)?.enough);
  return (
    <div className="omr">
      <main>
        <Radar data={data} header={header} />
        <Clouds from="#263140" line />

        {early.length > 0 && (
          <section className="w block">
            <h2 className="lead">{count(early.length)} {early.length === 1 ? "change is" : "changes are"} too new to place. What do you think?</h2>
            <div className="pair">{early.map((t) => (
              <div key={t.id} className="new" style={{ borderColor: `var(--${t.area_id}-ink)` }}>
                <p>{t.short_name}</p><p className="sf q">{t.reader_question}</p>
                <p className="quiet">Too early to say: {t.outlooks.at(-1)?.independent ?? 0} of the {data.needed} signals it needs. {t.joined_because}</p>
              </div>
            ))}</div>
          </section>
        )}

        <section className="w block">
          <Thread />
          <p className="sf lead">How does a signal move a dot?</p>
          <details className="works">
            <summary><strong className="sf">How the radar works</strong><span>Collect signals <b aria-hidden="true">→</b> Move the dots <b aria-hidden="true">→</b> Decide what to do</span><em>Show me how</em></summary>
            <div className="c3">
              <p>A signal is one thing that happened or was measured, such as a product launch or a study.</p>
              <p>A signal that supports our prediction moves its theme closer to the centre. One that goes against it moves the theme out. Stronger proof moves it further.</p>
              <p>Read the takeaway for your role, then <Link href="/ideas" prefetch={false}>choose an idea</Link> or <Link href="/skills" prefetch={false}>a skill to learn</Link>.</p>
              <p className="phone-only">Themes join and leave as the evidence changes.</p>
            </div>
          </details>
        </section>

        <Clouds from="#07090c" up line />
        <section className="night"><div className="w">
          <p className="sf lead small">So what should you do about it?</p>
          <h2>Takeaways</h2>
          <p className="under1">One thing to do this month, by role</p>
          <Takeaways takeaways={takeaways.map((t) => ({ ...t, theme: byId.get(t.theme_id)?.short_name ?? "" }))} />
        </div></section>
        <Clouds from="#263140" line />

        {signals.length > 0 && (
          <section className="w block">
            <p className="sf lead small">Here is the evidence behind it.</p>
            <h2>Signals this month</h2>
            <p className="under1">The strongest news and proof in {monthYear(all!.month)}</p>
            <div className="cards">{signals.map((s) => {
              const theme = byId.get(s.themes[0] ?? "");
              return (
                <article key={s.id}>
                  {theme && <p className="tag"><i style={{ background: `var(--${theme.area_id}-ink)` }} />{theme.short_name}</p>}
                  <h3><Link href={`/signals?signal=${s.id}`} prefetch={false}>{s.name}</Link></h3>
                  <p>{s.fact}</p>
                  <p className="quiet">{all!.rules.words[s.rating.level].name}{toneOf(s) === "gold" ? ", gold" : ""}. {s.for[0] && <>Source: {s.for[0].url ? <Outside href={s.for[0].url}>{s.for[0].publisher}</Outside> : s.for[0].publisher}</>}</p>
                </article>
              );
            })}</div>
            <p className="mid"><Link className="pill dark" href="/signals" prefetch={false}>See all signals</Link></p>
          </section>
        )}

        {moves.length > 0 && (
          <section className="w block">
            <Thread />
            <p className="sf lead small">And here is who is acting on it.</p>
            <h2>Market moves</h2>
            <p className="under1">What consulting and CRM firms changed</p>
            <div className="cards">{moves.map((s) => (
              <article key={s.id}><h3><Link href={`/signals?signal=${s.id}`} prefetch={false}>{s.name}</Link></h3><p>{s.fact}</p>{s.for[0] && <p className="quiet">{s.for[0].url ? <Outside href={s.for[0].url}>{s.for[0].publisher}</Outside> : s.for[0].publisher}{s.for[0].date && `, ${fullDate(s.for[0].date)}`}</p>}</article>
            ))}</div>
          </section>
        )}

        <section className="w block">
          <details className="works">
            <summary><strong className="sf">Read the radar as a table</strong><em>Show the table</em></summary>
            <div className="wide" tabIndex={0} role="region" aria-label="The radar as a table"><table>
              <thead><tr><th scope="col">Theme</th><th scope="col">Area</th><th scope="col">Chance today</th><th scope="col">What we expect</th></tr></thead>
              <tbody>{areas.flatMap((a) => themes.filter((t) => t.area_id === a.id).map((t) => { const o = t.outlooks.at(-1); return <tr key={t.id}><th scope="row">{t.name}</th><td>{a.name}</td><td>{o?.enough ? `${ringOf(o)}, ${o.percent}%` : "Too early to say"}</td><td>{t.in_plain_words}</td></tr>; }))}</tbody>
            </table></div>
          </details>
        </section>
      </main>
      <Foot>Chances are our own estimates, not facts.</Foot>
    </div>
  );
}
