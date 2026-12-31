import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { History } from "../../../components/history.tsx";
import { EvidenceRow, Label, Level, Marks, SourceLink, Words } from "../../../components/marks.tsx";
import { at, Page } from "../../../components/page.tsx";
import { Cell, Head, Row, Table } from "../../../components/table.tsx";
import { ask, type Asked } from "../../../lib/ask.ts";
import { explain, questionName } from "../../../lib/explain.ts";
import { getItem, type Evidence } from "../../../lib/read.ts";
import { READERS } from "../../../lib/records.ts";
import { requireOwner } from "../../../lib/require-owner.ts";
import { displayPoints, QUESTIONS } from "../../../lib/scoring.ts";
import { monthYear, READER_WORDS, TOPIC_NAMES } from "../../../lib/words.ts";

export const metadata: Metadata = { title: "Development" };

const VIEWS: [string, string[]][] = [["Consultants and analysts", ["consultant"]], ["Vendors", ["vendor"]], ["Independent researchers", ["researcher"]], ["Government", ["government"]], ["Press", ["press"]]];
const GRADES: Record<string, string> = { held: "Held", partly_held: "Partly held", missed: "Missed" };

export default async function ItemPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Asked }) {
  await requireOwner();
  const [{ id }, { issue: chosen }] = await Promise.all([params, ask(searchParams)]);
  const data = await getItem(id, chosen);
  if (!data?.item) notFound();
  const { issue, item: i, score, version, history, calls, figures } = data;
  const evidence = data.evidence.filter((e) => e.item_id === i.id).sort((a, b) => b.published.localeCompare(a.published));
  const why = score && version ? explain(score, version) : null;
  const says = (e: Evidence) => `${e.publisher}: ${figures[e.id] ? `${figures[e.id]!.text} ` : ""}${e.finding}.`;

  return (
    <Page path="/items" issue={issue}>
      <Link className="link" style={{ marginTop: -32 }} href={i.on_map ? at("/map", issue, { item: i.id }) : at("/old", issue, { item: i.id })} prefetch={false}>{i.on_map ? "Back to the evidence map" : "Back to the dashboard"}</Link>
      <div className="two" style={{ marginTop: 16, alignItems: "start" }}>
        <div>
          <h1>{i.title}</h1>
          <p className="lede"><Words text={i.whats_new} figures={figures} />{i.texts && i.texts.what_happened !== i.whats_new && <> <Words text={i.texts.what_happened} figures={figures} /></>}</p>
          {i.caution && <p style={{ marginTop: 12 }}><span className="brick">Caution.</span> <Words text={i.caution_reason!} figures={figures} /></p>}
        </div>
        <dl className="facts">
          <div><dt className="m">Topic</dt><dd>{TOPIC_NAMES[i.topic]}</dd></div>
          <div><dt className="m">{i.last_evidence ? "Latest evidence" : "Date"}</dt><dd>{monthYear(i.last_evidence ?? i.event_date)}</dd></div>
          {score && version && <div><dt className="m">In use</dt><dd>{version.level_wording.scale[score.scale]}</dd></div>}
          <div><dt className="m">Value score</dt><dd>{score ? `${displayPoints(score.points)} of 100, ${score.label}` : <Label label={null} />}</dd></div>
          <div><dt className="m">Review</dt><dd className="st" style={{ fontSize: 16 }}><Marks item={{ ...i, caution: false }} />{!i.label && <i>Not yet reviewed</i>}{i.review_state !== "not_yet_reviewed" && `${questionName(i.review_state)} by the owner`}</dd></div>
        </dl>
      </div>

      <section className="sec rule top" aria-label="What to do">
        {i.texts ? (
          <div className="c3">{READERS.map((r) => <div key={r}><h2 className="m" style={{ font: "inherit" }}>For {READER_WORDS[r].many}</h2><p className="sf h3" style={{ marginTop: 8 }}><Words text={i.texts![`action_${r}`]} figures={figures} /></p></div>)}</div>
        ) : (
          <><h2 className="m" style={{ font: "inherit" }}>For {READER_WORDS[i.action_reader].many}</h2><p className="sf h3" style={{ marginTop: 8 }}><Words text={i.action} figures={figures} /></p><SourceLink item={i} /></>
        )}
      </section>

      {evidence.length > 0 && (
        <>
          <section className="sec">
            <h2 style={{ marginBottom: 20 }}>The evidence, for and against</h2>
            <div className="c2" style={{ gridAutoFlow: "dense", rowGap: 32 }}>
              <div>{evidence.filter((e) => e.direction === "supports").map((e) => <EvidenceRow key={e.id} evidence={e} figures={figures} />)}</div>
              <div>{evidence.some((e) => e.direction === "contradicts") ? evidence.filter((e) => e.direction === "contradicts").map((e) => <EvidenceRow key={e.id} evidence={e} figures={figures} />)
                : <div className="rule" style={{ paddingTop: 16 }}><p className="m">Contradicts</p><p style={{ fontSize: 18 }}>No evidence found.</p></div>}</div>
            </div>
          </section>
          <section className="sec">
            <h2 style={{ marginBottom: 20 }}>Who says what</h2>
            <Table label="Who says what">
              {VIEWS.map(([name, views]) => [name, evidence.filter((e) => views.includes(e.publisher_view))] as const).filter(([name, said]) => said.length || !["Government", "Press"].includes(name)).map(([name, said]) => (
                <Row key={name}><Head width="32%"><span className="m">{name}</span></Head><Cell>{said.length ? said.map((e) => <p key={e.id}>{says(e)}</p>) : "No evidence found."}{name === "Consultants and analysts" && issue.sources_not_read.length > 0 && <p className="s m">{issue.sources_not_read.map((s) => `${s.publisher}: ${s.why}`).join(". ")}.</p>}</Cell></Row>
              ))}
            </Table>
          </section>
        </>
      )}

      {score && version && why ? (
        <>
          <section className="sec">
            <h2>Value score</h2>
            <p className="m" style={{ margin: "6px 0 20px" }}>{displayPoints(score.points)} of 100. Gold needs {version.limits.points.Gold}.{i.trial_score && " This is a trial score from one reviewer."}</p>
            <Table label="The three tests" head={[["Test", "40%"], ["Reached", "30%"], ["Highest label allowed"]]}>
              <Row><Head>Proof is strong enough</Head><Cell name="Reached">{score.proof} of 4</Cell><Cell name="Highest label allowed"><Label label={why.byProof} /></Cell></Row>
              <Row><Head>A business result moved</Head><Cell name="Reached">{score.result} of 4</Cell><Cell name="Highest label allowed"><Label label={why.byResult} /></Cell></Row>
              <Row><Head>Points earned, {version.limits.points.Gold} needed</Head><Cell name="Reached"><strong>{score.points}</strong></Cell><Cell name="Highest label allowed"><Label label={why.byPoints} /></Cell></Row>
            </Table>
            <p style={{ marginTop: 16, maxWidth: "72ch" }}>{why.text}</p>
            {why.rounded && <p className="src">{why.rounded}</p>}
          </section>
          <section className="sec">
            <h2 style={{ marginBottom: 20 }}>Where the points come from</h2>
            <Table label="Where the points come from" className="stk pts" head={[["Question", "18%"], ["Level", "14%"], ["Reason"], ["Points", "14%"]]}>
              {QUESTIONS.map((q) => (
                <Row key={q}>
                  <Head>{questionName(q)}</Head><Cell name="Level"><span className="lv"><Level level={score[q]} />{score[q]} of 4</span></Cell>
                  <Cell name="Reason">{score[`${q}_reason`]}</Cell><Cell name="Points" className="end">{((score[q] * version.weights[q]) / 4).toFixed(1)} of {version.weights[q]}</Cell>
                </Row>
              ))}
            </Table>
          </section>
          {calls.length > 0 && (
            <section className="sec">
              <h2 style={{ marginBottom: 20 }}>How earlier labels held up</h2>
              <Table label="How earlier labels held up" head={[["Issue"], ["Label then"], ["Checked after"], ["Grade"], ["Why"]]}>
                {calls.map((c) => <Row key={`${c.issue_id}${c.after_months}`}><Head>{monthYear(c.issue_id)}</Head><Cell name="Label then"><Label label={c.label} /></Cell><Cell name="Checked after">{c.after_months} months</Cell><Cell name="Grade">{GRADES[c.grade]}</Cell><Cell name="Why">{c.reason}</Cell></Row>)}
              </Table>
            </section>
          )}
          <History past={history} />
        </>
      ) : <section className="sec hair top"><h2>Value score</h2><p style={{ marginTop: 10, maxWidth: "72ch" }}>Not scored yet. A score needs evidence for each of five questions: result, proof, scale, durability and repeatability.</p></section>}
    </Page>
  );
}
