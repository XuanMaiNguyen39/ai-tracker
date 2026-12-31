import type { Metadata } from "next";
import Link from "next/link";
import { Outside } from "../../components/marks.tsx";
import { Radar } from "../../components/radar.tsx";
import { Takeaways } from "../../components/takeaways.tsx";
import { ringOf } from "../../lib/radar.ts";
import { getRadar } from "../../lib/read-radar.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import { count, fullDate, monthYear } from "../../lib/words.ts";
import "./radar.css";

export const metadata: Metadata = { title: "On My Radar" };

const MENU = [["/radar", "Radar", "The big picture"], ["/map", "Signals", "News and proof behind it"], ["/ideas", "Ideas", "What you could build"], ["/skills", "Skills", "What to learn next"]] as const;

export default async function RadarPage() {
  await requireOwner();
  const data = await getRadar();
  const header = (
    <header className="w top1">
      <h1><span className="sf">On My Radar</span><Ping /></h1>
      <nav aria-label="Main">
        {MENU.map(([to, name, what]) => <Link key={to} href={to} prefetch={false} aria-current={to === "/radar" ? "page" : undefined}><span>{name}</span><small>{what}</small></Link>)}
        <Link href="/desk" prefetch={false}><span>Desk</span><small>For the owner</small></Link>
      </nav>
    </header>
  );
  if (!data) return <div className="omr"><main><section className="op" data-scene="done">{header}<p className="w empty">No theme has been added yet.</p></section></main></div>;

  const { themes, takeaways, signals, areas } = data;
  const byId = new Map(themes.map((t) => [t.id, t]));
  const early = themes.filter((t) => !t.outlooks.at(-1)?.enough);
  return (
    <div className="omr">
      <main>
        <Radar data={data} header={header} />
        <div className="dusk" aria-hidden="true"><Thread /></div>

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
            </div>
          </details>
        </section>

        <div className="dusk up" aria-hidden="true"><Thread /></div>
        <section className="night"><div className="w">
          <p className="sf lead small">So what should you do about it?</p>
          <h2>Takeaways</h2>
          <p className="under1">One thing to do this month, by role</p>
          <Takeaways takeaways={takeaways.map((t) => ({ ...t, theme: byId.get(t.theme_id)?.short_name ?? "" }))} />
        </div></section>
        <div className="dusk" aria-hidden="true"><Thread /></div>

        {signals.length > 0 && (
          <section className="w block">
            <p className="sf lead small">Here is the evidence behind it.</p>
            <h2>Signals this month</h2>
            <p className="under1">The strongest news and proof in {monthYear(data.month)}</p>
            <div className="cards">{signals.map((s) => {
              const t = byId.get(s.theme_id);
              return t && (
                <article key={s.id}>
                  <p className="tag"><i style={{ background: `var(--${t.area_id}-ink)` }} />{t.short_name}</p>
                  <h3>{s.finding}</h3>
                  <p>{s.direction === "supports" ? "Supports our prediction, so it pulls the dot closer." : s.direction === "contradicts" ? "Goes against our prediction, so it pushes the dot out." : "Useful to know, but it moves nothing."}</p>
                  <p className="quiet">{s.url ? <Outside href={s.url}>{s.publisher}</Outside> : s.publisher}, {fullDate(s.published)}</p>
                </article>
              );
            })}</div>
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
      <footer className="w foot"><p>Text on this site is written by AI. Chances are our own estimates, not facts.</p></footer>
    </div>
  );
}

/** The green guide line. Its dot travels down as the page scrolls; without motion the line is simply there. */
const Thread = () => <span className="thread" aria-hidden="true"><i /></span>;

const Ping = () => (
  <svg className="ping" viewBox="0 0 200 152" aria-hidden="true">
    <path d="M169.3 94.3A70 70 0 0 0 30.7 94.3M193.5 94.2A94 94 0 0 0 6.5 94.2" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
    <path d="M50 104a50 50 0 0 1 100 0v28q0 16-16 16h-68q-16 0-16-16z" fill="#fff" />
    <ellipse cx="94" cy="88" rx="7.5" ry="13" fill="#05070a" /><ellipse cx="125" cy="88" rx="7.5" ry="13" fill="#05070a" />
    <circle cx="152.6" cy="26.1" r="16" fill="#4be3a4" stroke="#05070a" strokeWidth="8" paintOrder="stroke" />
  </svg>
);
