import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RestsOn } from "../../components/basis.tsx";
import { Words } from "../../components/marks.tsx";
import { Page } from "../../components/page.tsx";
import { ask, type Asked } from "../../lib/ask.ts";
import { listIdeas } from "../../lib/read.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import { monthYear } from "../../lib/words.ts";

export const metadata: Metadata = { title: "Ideas" };
const KINDS = { start_up: "Start-up", product: "Product", proposal: "Proposal" };
const FIELDS = { our_domain: "our domain", open_field: "open field" };
const STATUS: Record<string, string> = { interested: "Interested", testing: "Testing", dropped: "Dropped" };

export default async function Ideas({ searchParams }: { searchParams: Asked }) {
  await requireOwner();
  const data = await listIdeas((await ask(searchParams)).issue);
  if (!data) notFound();
  const { issue, ideas, items, reports, figures } = data;
  return (
    <Page path="/ideas" issue={issue}>
      <h1>Ideas</h1>
      <p className="lede" style={{ marginBottom: 48 }}>These are guesses with a cheap test attached. The evidence supports the problem, not the success of the idea.</p>
      {!ideas.length && <p>No ideas in this issue.</p>}
      {ideas.map((d, n) => (
        <article key={d.id} className={`${n ? "hair" : "rule"} c2`} style={{ padding: "28px 0 32px" }}>
          <div>
            <p className="m">{KINDS[d.kind]}, {FIELDS[d.field]}{issue.all && `, ${monthYear(d.issue_id)}`}</p>
            <h2 style={{ marginTop: 6 }}>{d.title}</h2>
            <p style={{ fontSize: 18, marginTop: 10, maxWidth: "46ch" }}><Words text={d.problem} figures={figures} /></p>
            <p className="s on" style={{ marginTop: 10, columnGap: 20 }}><RestsOn ids={d.rests_on} items={items} reports={reports} issue={issue} /></p>
          </div>
          <div>
            <p className="advice"><em>Cheapest first test.</em> <Words text={d.first_test} figures={figures} /></p>
            <dl className="facts wide" style={{ marginTop: 12 }}>
              <div><dt className="m">Who would pay</dt><dd><Words text={d.who_pays} figures={figures} /></dd></div>
              <div><dt className="m">Why now</dt><dd><Words text={d.why_now} figures={figures} /></dd></div>
              <div><dt className="m">Proved wrong if</dt><dd><Words text={d.proves_it_wrong} figures={figures} /></dd></div>
              {d.owner_status && <div><dt className="m">Your decision</dt><dd>{STATUS[d.owner_status]}</dd></div>}
            </dl>
          </div>
        </article>
      ))}
    </Page>
  );
}
