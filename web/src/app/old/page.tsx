// The first version of the dashboard. My Radar replaced it on 31 December 2026. It is kept, and no menu of the new pages leads here.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Label, Logo, Marks, Outside, SourceLink, Words } from "../../components/marks.tsx";
import { at, Page } from "../../components/page.tsx";
import { Pick, Picked, Picker } from "../../components/picker.tsx";
import { Cell, Head, Row, Table } from "../../components/table.tsx";
import { ask, type Asked } from "../../lib/ask.ts";
import { calendar, widths } from "../../lib/calendar.ts";
import { getDashboard, type Issue, type Item, type Moved } from "../../lib/read.ts";
import { READERS } from "../../lib/records.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import { addMonths, count, fullDate, monthName, monthYear, plain, READER_WORDS, shortMonth, TOPIC_NAMES, TOPIC_ORDER, type Figures } from "../../lib/words.ts";

export const metadata: Metadata = { title: "Dashboard" };

export default async function Dashboard({ searchParams }: { searchParams: Asked }) {
  await requireOwner();
  const { issue: chosen, item } = await ask(searchParams);
  const data = await getDashboard(chosen);
  if (!data) notFound();
  const { issue, items, figures, advice, topics, reports, finds, settings, moved } = data;
  const shown = items.filter((i) => i.event_date < addMonths(issue.month, 1) && (issue.all || i.status !== "archived"));
  const byId = new Map(items.map((i) => [i.id, i]));
  const topicCount = new Set(shown.map((i) => i.topic)).size;
  const labels = (["Gold", "Promising", "Watch", "Unproven", null] as const).filter((l) => shown.some((i) => i.label === l));
  const recent = reports.filter((r) => r.covers_month > addMonths(issue.month, -12)).sort((a, b) => Number(b.from_new_source) - Number(a.from_new_source) || b.published.localeCompare(a.published)).slice(0, 10);

  return (
    <Page path="/old" issue={issue}>
      <div className="two">
        <div>
          <h1>Technology tracker</h1>
          <p className="lede">What is new in AI and enterprise technology, what it does, and what to do about it. Each development also carries a value score, once there is enough evidence to judge it.</p>
        </div>
        <div>
          <p className="sf big">{shown.length}</p>
          <p style={{ marginTop: 6 }}>{shown.length === 1 ? "development" : "developments"} tracked, across {count(topicCount).toLowerCase()} {topicCount === 1 ? "topic" : "topics"}</p>
          <Link className="link" href={at("/map", issue)} prefetch={false}>Open the evidence map</Link>
        </div>
      </div>

      <Latest items={shown} issue={issue} figures={figures} asked={item} months={settings.months} highlights={settings.highlights} />

      <section className="sec rule top" aria-label="Advice for each reader">
        <div className="c3">
          {READERS.map((reader) => {
            const words = READER_WORDS[reader];
            return (
              <div key={reader} style={{ display: "flex", flexDirection: "column" }}>
                <h2>For {words.many}</h2>
                <p className="m" style={{ marginTop: 4 }}>{words.question}</p>
                <ul className="do" style={{ flex: 1, marginTop: 14 }}>
                  {advice.filter((a) => a.reader === reader).slice(0, 5).map((a) => <li key={a.id}><Words text={a.body} figures={figures} /></li>)}
                </ul>
                <Link className="link" style={{ marginTop: 4, alignSelf: "flex-start" }} href={at(reader === "student" ? "/skills" : "/map", issue, reader === "student" ? {} : { reader })} prefetch={false}>{words.more}</Link>
              </div>
            );
          })}
        </div>
      </section>

      <section className="sec">
        <h2 style={{ marginBottom: 20 }}>Developments by topic</h2>
        <Table label="Developments by topic" head={[["Topic", "21%"], ["Where it stands", "33%"], ["Proof still missing", "20%"], ["Based on"]]}>
          {TOPIC_ORDER.map((topic) => {
            const reading = topics.filter((t) => t.topic === topic).sort((a, b) => b.issue_id.localeCompare(a.issue_id))[0];
            const basis = (reading?.rests_on ?? []).map((id) => byId.get(id)).filter((i) => i !== undefined);
            return (
              <Row key={topic}>
                <Head><span className="sf h3">{TOPIC_NAMES[topic]}</span></Head>
                <Cell name="Where it stands">{reading ? <Words text={reading.where_it_stands} figures={figures} /> : "Not covered in this issue."}</Cell>
                <Cell name={reading && "Proof still missing"}>{reading && <Words text={reading.missing_proof} figures={figures} />}</Cell>
                <Cell name={basis.length ? "Based on" : undefined} className="s end"><span className="on" style={{ textAlign: "left" }}>{basis.map((i) => <Basis key={i.id} item={i} issue={issue} />)}</span></Cell>
              </Row>
            );
          })}
        </Table>
        <p className="s on" style={{ marginTop: 14 }}>{labels.map((l) => <Label key={l} label={l} />)}</p>
        <p className="src">A reading of this issue’s developments and reports.{topics.some((t) => t.review_state === "not_yet_reviewed") && " Not yet reviewed."}</p>
      </section>

      <section className="sec c2">
        <div>
          <h2>Reports from industry leaders</h2>
          <p className="m" style={{ marginTop: 10, maxWidth: "44ch" }}>What the publishers found this year. Each one measured something different, so do not compare the numbers.</p>
        </div>
        <div>
          {recent.length ? (
            <Table label="Reports from industry leaders">
              {recent.map((r) => (
                <Row key={r.id}>
                  <Cell width="96px"><span className="sf" style={{ fontSize: 26, lineHeight: 1 }}>{r.figure && figures[r.id]!.text}</span></Cell>
                  <Cell>{r.finding}{r.about_itself && <span className="s m" style={{ display: "block", marginTop: 4 }}>The publisher reports on itself. Data: {r.data_covered}. Interest: {r.publisher_interest}.</span>}</Cell>
                  <Cell width="34%" className="m s">{r.url ? <Outside href={r.url}>{r.firm}</Outside> : r.firm}{!/\d{4}/.test(r.firm) && `, ${monthYear(r.published)}`}{r.from_new_source && <i style={{ display: "block" }}>New source</i>}</Cell>
                </Row>
              ))}
            </Table>
          ) : <p>No report has been read for this issue.</p>}
          {issue.sources_not_read.length > 0 && <p className="src">{issue.sources_not_read.map((s) => `${s.publisher}: ${s.why}`).join(". ")}.</p>}
          {finds.length > 0 && (
            <>
              <h3 style={{ marginTop: 28 }}>Also found</h3>
              <p className="s m">Reports that look worth reading. They are not read yet, so nothing here rests on them.</p>
              <ul className="do" style={{ marginTop: 10 }}>{finds.map((f) => <li key={f.id}><Outside href={f.url}>{f.title}</Outside>, {f.publisher} <i className="s m">Not read yet</i></li>)}</ul>
            </>
          )}
        </div>
      </section>

      <WhatMoved moved={moved} issue={issue} />
    </Page>
  );
}

/** On the map: to its insight. Everything else: straight to the source. */
function Basis({ item, issue }: { item: Item; issue: Issue }) {
  const url = item.sources.find((s) => s.url)?.url;
  return (
    <span className={`lb ${item.label ?? ""}`}>
      {item.on_map ? <Link href={at("/map", issue, { item: item.id })} prefetch={false}>{item.short_name}</Link> : url ? <Outside href={url}>{item.short_name}</Outside> : item.short_name}
      <span className="sr"> ({item.label ?? "Not scored yet"})</span>
    </span>
  );
}

function Latest({ items, issue, figures, asked, months, highlights }: { items: Item[]; issue: Issue; figures: Figures; asked?: string; months: number; highlights: number }) {
  const columns = calendar(items, issue.month, months, highlights, { short: shortMonth, full: monthName });
  const boxed = new Set(columns.flatMap((c) => c.highlighted.map((i) => i.id)));
  const newest = columns.flatMap((c) => c.highlighted).sort((a, b) => b.event_date.localeCompare(a.event_date))[0] ?? items[0];
  const first = items.find((i) => i.id === asked) ?? newest;
  if (!first) return <section className="sec"><h2>Latest developments</h2><p className="gap">Nothing has been added yet.</p></section>;
  return (
    <section className="sec">
      <div className="spread" style={{ marginBottom: 20 }}>
        <h2>Latest developments</h2>
        <p className="s m">Shaded boxes are on the evidence map. The rest are other new releases.</p>
      </div>
      <Picker first={first.id}>
        <div className="lt">
          <div className="cal" style={{ gridTemplateColumns: widths(columns) }}>
            {columns.map((c) => {
              const total = c.highlighted.length + c.others.length;
              return (
                <div key={c.month ?? "older"} role="group" aria-label={c.full} className={`mo${total ? "" : " no"}${total && !c.highlighted.length ? " lone" : ""}`}>
                  <p className="mh"><span className="sh">{c.short}</span><span className="fu">{c.full}</span></p>
                  <div className="mc">
                    {[...c.highlighted, ...c.others].map((i) => boxed.has(i.id) ? (
                      <Pick key={i.id} id={i.id} className="ev">
                        <span className="sf en">{i.short_name}</span>
                        <span className="s">{plain(i.texts!.finding, figures)}</span>
                        <span className="st"><Label label={i.label} />{i.caution && <span className="brick">Caution</span>}{i.start_up && <span>Start-up</span>}</span>
                      </Pick>
                    ) : (
                      <Pick key={i.id} id={i.id} className="ot"><Logo name={i.organisation} /><span>{i.short_name}{i.start_up && <span className="m"> Start-up</span>}</span></Pick>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="dt" aria-live="polite">{items.map((i) => <Picked key={i.id} id={i.id}><Details item={i} issue={issue} figures={figures} older={i.month < addMonths(issue.month, 1 - months)} /></Picked>)}</div>
        </div>
      </Picker>
    </section>
  );
}

function Details({ item: i, issue, figures, older }: { item: Item; issue: Issue; figures: Figures; older: boolean }) {
  const date = older ? monthYear(i.event_date) : fullDate(i.event_date);
  if (i.on_map) {
    return (
      <>
        <div><p className="m">{i.title}, {date}</p><h3 className="dh"><Words text={i.texts!.headline} figures={figures} /></h3></div>
        <div>
          <p><Words text={i.texts!.what_happened} figures={figures} /></p>
          <p className="dw"><Words text={i.texts!.why_it_matters} figures={figures} /></p>
          <div className="spread" style={{ alignItems: "center", marginTop: 8 }}><span className="st"><Label label={i.label} points={i.points} /><Marks item={i} /></span><Link className="link" href={at("/map", issue, { item: i.id })} prefetch={false}>See it on the evidence map</Link></div>
        </div>
      </>
    );
  }
  return (
    <>
      <div><p className="m">{date}</p><h3 className="dh">{i.title}</h3></div>
      <div>
        <p><Words text={i.whats_new} figures={figures} /></p>
        <p className="advice"><em>For {READER_WORDS[i.action_reader].many}.</em> <Words text={i.action} figures={figures} /></p>
        <div className="spread" style={{ alignItems: "center", marginTop: 8 }}><span className="st"><Label label={i.label} points={i.points} /><Marks item={i} /></span><SourceLink item={i} /></div>
      </div>
    </>
  );
}

function WhatMoved({ moved, issue }: { moved: Moved; issue: Issue }) {
  const names = (items: Item[]) => items.map((i, n) => <span key={i.id}>{n > 0 && ", "}<Link href={at(`/items/${i.id}`, issue)} prefetch={false}>{i.short_name}</Link></span>);
  const rows: [string, React.ReactNode][] = !moved ? [] : ([
    ["New", moved.added.length, names(moved.added)],
    ["Label went up", moved.raised.length, moved.raised.map(([i, was], n) => <span key={i.id}>{n > 0 && ", "}{names([i])} from {was} to {i.label}</span>)],
    ["Label went down", moved.lowered.length, moved.lowered.map(([i, was], n) => <span key={i.id}>{n > 0 && ", "}{names([i])} from {was} to {i.label}</span>)],
    ["Stalled", moved.stalled.length, names(moved.stalled)],
    ["Archived", moved.archived.length, names(moved.archived)],
  ] as [string, number, React.ReactNode][]).filter(([, n]) => n > 0).map(([name, , what]) => [name, what]);
  return (
    <section className="sec hair top">
      <div className="spread" style={{ justifyContent: "flex-start", gap: "6px 40px" }}>
        <h2>What moved</h2>
        <p style={{ flex: "1 1 420px" }}>{!moved ? `This is the first issue, so there is nothing to compare yet. From ${monthName(addMonths(issue.month, 1))}, new, changed and stalled developments appear here.` : rows.length ? `Compared with ${monthYear(moved.since)}.` : `Nothing has changed since ${monthYear(moved.since)}.`}</p>
      </div>
      {rows.length > 0 && <dl className="facts gap">{rows.map(([name, what]) => <div key={name}><dt className="m">{name}</dt><dd>{what}</dd></div>)}</dl>}
    </section>
  );
}
