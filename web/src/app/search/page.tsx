import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Label, Outside, Words } from "../../components/marks.tsx";
import { at, Page } from "../../components/page.tsx";
import { ask, type Asked } from "../../lib/ask.ts";
import { searchItems } from "../../lib/read.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import { list, monthYear, TOPIC_NAMES, TOPIC_ORDER } from "../../lib/words.ts";

export const metadata: Metadata = { title: "Search" };
const LABELS = [["Gold", "Gold"], ["Promising", "Promising"], ["Watch", "Watch"], ["Unproven", "Unproven"], ["none", "Not scored yet"]] as const;

export default async function Search({ searchParams }: { searchParams: Asked }) {
  await requireOwner();
  const { issue: chosen, q, topic, label } = await ask(searchParams);
  const data = await searchItems({ q, topic, label }, chosen);
  if (!data) notFound();
  const { issue, foundItems, foundReports, foundSkills, figures } = data;
  const now = { q, topic, label };
  const filter = (name: string, value: string | undefined, words: string, on: boolean) => <Link key={words} href={at("/search", issue, { ...now, [name]: value })} prefetch={false} aria-current={on ? "true" : undefined}>{words}</Link>;
  const chosenWords = [q && `“${q}”`, topic && TOPIC_NAMES[topic], label && LABELS.find(([value]) => value === label)![1]].filter((w): w is string => Boolean(w));
  const total = foundItems.length + foundReports.length + foundSkills.length;
  return (
    <Page path="/search" issue={issue}>
      <h1>Search</h1>
      <form method="get" role="search" className="gap" style={{ display: "flex", gap: 20, alignItems: "flex-end", maxWidth: 640 }}>
        {chosen && <input type="hidden" name="issue" value={chosen} />}{topic && <input type="hidden" name="topic" value={topic} />}{label && <input type="hidden" name="label" value={label} />}
        <label style={{ flex: 1 }}><span className="m">Words to look for</span><input type="search" name="q" defaultValue={q} maxLength={200} /></label>
        <button className="btn">Search</button>
      </form>
      <nav className="tabs gap" aria-label="Topic">{filter("topic", undefined, "All topics", !topic)}{TOPIC_ORDER.map((t) => filter("topic", t, TOPIC_NAMES[t], t === topic))}</nav>
      <nav className="tabs" aria-label="Label">{filter("label", undefined, "All labels", !label)}{LABELS.map(([value, words]) => filter("label", value, words, value === label))}</nav>

      {!total ? (
        <p className="note">No items match {list(chosenWords)}. <Link href={at("/search", issue)} prefetch={false}>Clear the search and filters</Link></p>
      ) : (
        <>
          {foundItems.length > 0 && (
            <section className="sec" style={{ marginTop: 40 }}>
              <h2 style={{ marginBottom: 12 }}>Developments <span className="m">{foundItems.length}</span></h2>
              <ul className="do">{foundItems.map((i) => <li key={i.id}><span className="spread"><Link className="sf h3" href={at(`/items/${i.id}`, issue)} prefetch={false}>{i.title}</Link><span className="st"><Label label={i.label} points={i.points} />{i.caution && <span className="brick">Caution</span>}<span className="m">{monthYear(i.event_date)}</span></span></span><p><Words text={i.whats_new} figures={figures} /></p></li>)}</ul>
            </section>
          )}
          {foundReports.length > 0 && (
            <section className="sec">
              <h2 style={{ marginBottom: 12 }}>Reports <span className="m">{foundReports.length}</span></h2>
              <ul className="do">{foundReports.map((r) => <li key={r.id}>{r.url ? <Outside href={r.url}>{r.firm}</Outside> : r.firm}: {figures[r.id]?.text} {r.finding}</li>)}</ul>
            </section>
          )}
          {foundSkills.length > 0 && (
            <section className="sec">
              <h2 style={{ marginBottom: 12 }}>Skills <span className="m">{foundSkills.length}</span></h2>
              <ul className="do">{foundSkills.map((s) => <li key={s.id}><Link href={at("/skills", issue)} prefetch={false}>{s.name}</Link>. <Words text={s.first_step} figures={figures} /></li>)}</ul>
            </section>
          )}
        </>
      )}
    </Page>
  );
}
