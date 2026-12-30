import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Label, Marks, Outside } from "../../components/marks.tsx";
import { Page } from "../../components/page.tsx";
import { getDesk } from "../../lib/read.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import { displayPoints } from "../../lib/scoring.ts";
import { count, monthYear } from "../../lib/words.ts";

export const metadata: Metadata = { title: "Owner’s desk" };

/** Shows what each step will hold. The buttons that change records arrive with the monthly run. */
export default async function Desk() {
  await requireOwner();
  const data = await getDesk();
  if (!data) notFound();
  const { issue, items, sources } = data;
  const firms = sources.filter((s) => s.person_only);
  const automatic = sources.filter((s) => s.lane === "open" || s.lane === "ask_first");
  const waiting = items.filter((i) => i.on_map && i.review_state === "not_yet_reviewed").sort((a, b) => b.points! - a.points!);
  return (
    <Page path="/desk" issue={null}>
      <h1>Owner’s desk</h1>
      <p className="lede">{monthYear(issue.month)}, in four steps.</p>
      <p className="note">You can look around, but nothing here changes a record yet. The buttons arrive with the monthly run.</p>
      <ol className="steps">
        <li className="sec c2">
          <div><h2>1. Start the run</h2><p style={{ marginTop: 12 }}>One press will start everything the sources allow. Then your reading list opens.</p></div>
          <div><p>{count(automatic.length)} {automatic.length === 1 ? "source is" : "sources are"} set up for software to read once cleared.</p><Link className="link" href="/desk/sources" prefetch={false}>See every source and its rule</Link></div>
        </li>
        <li className="sec hair top c2">
          <div><h2>2. Read {count(firms.length).toLowerCase()} {firms.length === 1 ? "firm" : "firms"}</h2><p style={{ marginTop: 12 }}>These firms do not allow software to read their reports. You read them and write a short note in your own words.</p></div>
          <ul className="do">{firms.map((f) => <li key={f.id}><Outside href={f.url}>{f.publisher}</Outside></li>)}</ul>
        </li>
        <li className="sec hair top c2">
          <div><h2>3. Review new items</h2><p style={{ marginTop: 12 }}>{count(waiting.length)} {waiting.length === 1 ? "item is" : "items are"} waiting for you. You will be able to accept, lower or reject each one.</p></div>
          <ul className="do">{waiting.map((i) => <li key={i.id}><Link href={`/items/${i.id}`} prefetch={false}>{i.title}</Link><span className="st" style={{ display: "flex" }}>{displayPoints(i.points!)} <Label label={i.label} /><Marks item={i} /></span></li>)}</ul>
        </li>
        <li className="sec hair top c2">
          <div><h2>4. Finish the month</h2><p style={{ marginTop: 12 }}>Finishing locks the month as published. Anything not reviewed stays marked “Not yet reviewed”.</p></div>
          <p>{issue.frozen_at ? "This month is finished." : "This month is still open."}</p>
        </li>
      </ol>
      <form action="/auth/sign-out" method="post" className="sec hair top"><button className="link">Sign out</button></form>
    </Page>
  );
}
