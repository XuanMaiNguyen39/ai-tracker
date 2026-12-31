import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EvidenceMap } from "../../components/map.tsx";
import { Label, Level, Marks, Words } from "../../components/marks.tsx";
import { at, Page } from "../../components/page.tsx";
import { ask, type Asked } from "../../lib/ask.ts";
import { getEvidenceMap } from "../../lib/read.ts";
import { READERS } from "../../lib/records.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import { displayPoints, QUESTIONS } from "../../lib/scoring.ts";
import { count, monthYear, plain, READER_WORDS, type Reader } from "../../lib/words.ts";

export const metadata: Metadata = { title: "Evidence map" };

export default async function Map({ searchParams }: { searchParams: Asked }) {
  await requireOwner();
  const { issue: chosen, item, reader } = await ask(searchParams);
  const data = await getEvidenceMap(chosen);
  if (!data) notFound();
  const { issue, onMap, evidence, figures, scores } = data;
  const gold = onMap.filter((i) => i.label === "Gold").length;
  const strong = onMap.filter((i) => i.proof! >= 3 && i.result! >= 2).length;
  const labels = (["Gold", "Promising", "Watch"] as const).filter((l) => onMap.some((i) => i.label === l));

  const insights = onMap.map((i) => {
    const score = scores.find((s) => s.item_id === i.id);
    const sources = [...new Set(evidence.filter((e) => e.item_id === i.id).map((e) => `${e.publisher}, ${monthYear(e.published)}`))];
    return {
      id: i.id, title: i.title, points: displayPoints(i.points!), headline: plain(i.texts!.headline, figures),
      marks: <><Label label={i.label} /><Marks item={i} /></>,
      advice: Object.fromEntries(READERS.map((r) => [r, <span key={r}><em>{READER_WORDS[r].lead}</em> <Words text={i.texts![`action_${r}`]} figures={figures} /></span>])) as Record<Reader, React.ReactNode>,
      body: (
        <>
          <p><Words text={i.texts!.what_happened} figures={figures} /> <Words text={i.texts!.why_it_matters} figures={figures} /></p>
          {i.caution && <p><span className="brick">Caution.</span> <Words text={i.caution_reason!} figures={figures} /></p>}
          {score && (
            <dl className="lv5">
              {QUESTIONS.map((q) => <div key={q} className="s" style={{ display: "flex", flexDirection: "column-reverse", gap: 6 }}><dt className="m">{q[0]!.toUpperCase() + q.slice(1)}</dt><dd className="lv"><Level level={score[q]} />{score[q]}<span className="sr"> of 4</span></dd></div>)}
            </dl>
          )}
          <p className="s m spread" style={{ alignItems: "center", gap: "0 20px" }}>
            <Link className="link" style={{ fontSize: 16 }} href={at(`/items/${i.id}`, issue)} prefetch={false}>Check the evidence</Link><span>Source: {sources.join("; ")}</span>
          </p>
        </>
      ),
    };
  });

  return (
    <Page path="/map" issue={issue} className="mm" full>
      <EvidenceMap
        title={<h1>Evidence map</h1>}
        readers={READERS.map((r) => [r, READER_WORDS[r].one])}
        firstReader={reader ?? "consultant"}
        first={onMap.find((i) => i.id === item)?.id ?? onMap[0]?.id ?? ""}
        points={onMap.map((i) => ({ id: i.id, name: i.short_name, title: i.title, points: displayPoints(i.points!), label: i.label!, result: i.result!, proof: i.proof! }))}
        insights={insights}
        legend={labels.map((l) => <Label key={l} label={l} />)}
        notes={
          <p className="src" style={{ marginTop: 4 }}>
            {gold ? `${count(gold)} of the ${count(onMap.length).toLowerCase()} reached Gold.` : `No development reached Gold this month. ${count(strong)} of the ${count(onMap.length).toLowerCase()} ${strong === 1 ? "has" : "have"} proof and a result strong enough for it.`} Pick a point to open its insight.
            Numbers are scores out of 100.{onMap.some((i) => i.trial_score) && " These are trial scores from one reviewer."} Sources are linked under each insight.
          </p>
        }
        table={
          <table>
            <thead><tr><th scope="col">Development</th><th scope="col">Result</th><th scope="col">Proof</th><th scope="col">Score</th><th scope="col">Label</th></tr></thead>
            <tbody>{onMap.map((i) => <tr key={i.id}><th scope="row">{i.short_name}</th><td>{i.result} of 4</td><td>{i.proof} of 4</td><td>{displayPoints(i.points!)}</td><td><Label label={i.label} /></td></tr>)}</tbody>
          </table>
        }
        empty={<p>Nothing has enough evidence for the map in this issue. <Link href={at("/old", issue)} prefetch={false}>See the latest developments</Link></p>}
      />
    </Page>
  );
}
