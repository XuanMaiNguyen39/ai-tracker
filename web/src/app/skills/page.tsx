import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RestsOn } from "../../components/basis.tsx";
import { Label, Outside, Words } from "../../components/marks.tsx";
import { Page } from "../../components/page.tsx";
import { Cell, Head, Row, Table } from "../../components/table.tsx";
import { ask, type Asked } from "../../lib/ask.ts";
import { listSkills } from "../../lib/read.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import { count, fullDate, TOPIC_NAMES } from "../../lib/words.ts";

export const metadata: Metadata = { title: "Skills" };
const STATUS: Record<string, string> = { open: "Open", restricted: "Restricted", retiring: "Retiring", closed: "Closed" };

export default async function Skills({ searchParams }: { searchParams: Asked }) {
  await requireOwner();
  const data = await listSkills((await ask(searchParams)).issue);
  if (!data) notFound();
  const { issue, skills, options, items, reports, figures } = data;
  return (
    <Page path="/skills" issue={issue}>
      <h1>Skills and certifications</h1>
      <p className="lede" style={{ marginBottom: 48 }}>{count(skills.length)} {skills.length === 1 ? "skill" : "skills"} drawn from the developments and reports in this issue.{skills.length > 1 && " The best-supported come first."}</p>
      {skills.length > 0 && (
        <>
          <h2 style={{ marginBottom: 20 }}>Skills to learn</h2>
          <Table label="Skills to learn" head={[["Skill", "25%"], ["What we found", "33%"], ["First step", "23%"], ["Evidence"]]}>
            {skills.map((s) => (
              <Row key={s.id}>
                <Head><span className="m s" style={{ display: "block", marginBottom: 2 }}>{TOPIC_NAMES[s.topic]}</span><span className="sf h3">{s.name}</span></Head>
                <Cell name="What we found"><Words text={s.what_was_found} figures={figures} /></Cell>
                <Cell name="First step"><Words text={s.first_step} figures={figures} /></Cell>
                <Cell name="Evidence" className="s">
                  {s.best_label === "Watch" || s.best_label === "Unproven" ? <span className={`lb ${s.best_label}`}>Early signal</span> : <Label label={s.best_label} />}
                  <span className="stack"><RestsOn ids={s.rests_on} items={items} reports={reports} issue={issue} /></span>
                </Cell>
              </Row>
            ))}
          </Table>
          <p className="src">Early signal means the item is still on Watch or Unproven. Not scored yet means the skill rests on reports or releases that have no value score.</p>
        </>
      )}
      <section className="sec">
        <h2 style={{ marginBottom: 20 }}>Certifications</h2>
        {options.length ? (
          <Table label="Certifications" head={[["Certification", "34%"], ["Status", "14%"], ["What to know"], ["Last checked", "16%"]]}>
            {options.map((o) => (
              <Row key={o.id}>
                <Head>{o.url ? <Outside href={o.url}>{o.name}</Outside> : o.name}</Head><Cell name="Status">{STATUS[o.status]}</Cell>
                <Cell name={o.what_to_know ? "What to know" : undefined}>{o.what_to_know}</Cell><Cell name="Last checked" className="m">{o.last_checked ? fullDate(o.last_checked) : "Not checked yet"}</Cell>
              </Row>
            ))}
          </Table>
        ) : <p>No certifications are listed yet.</p>}
        <p className="gap" style={{ maxWidth: "72ch" }}>Check the status before you book.</p>
        <p className="src">Job demand by country appears here once the Indeed Hiring Lab data is loaded. Cost and level are not collected yet.</p>
      </section>
    </Page>
  );
}
