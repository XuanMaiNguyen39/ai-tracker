import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Outside } from "../../../components/marks.tsx";
import { Page } from "../../../components/page.tsx";
import { Cell, Head, Row, Table } from "../../../components/table.tsx";
import { listSources } from "../../../lib/read.ts";
import { requireOwner } from "../../../lib/require-owner.ts";

export const metadata: Metadata = { title: "Sources" };
const LANES: [string | null, string, string][] = [
  ["open", "Open", "The terms allow software to read these."],
  ["ask_first", "Ask first", "Software reads these only once they are cleared."],
  ["person_only", "Read by you", "The terms do not allow software. Only you read these."],
  [null, "Not read", "No rule has been set, so nothing reads these."],
];
const ROUTES: Record<string, string> = { api: "Data service", feed: "News feed", single_page: "One page at a time", data_file: "Data file", owner_reads: "You read it" };

export default async function Sources() {
  await requireOwner();
  const data = await listSources();
  if (!data) notFound();
  return (
    <Page path="/desk/sources" issue={null}>
      <Link className="link" style={{ marginTop: -32 }} href="/desk" prefetch={false}>Back to the owner’s desk</Link>
      <h1 style={{ marginTop: 16 }}>Sources</h1>
      <p className="lede">Every source and the rule it follows. A source that is not here is never read.</p>
      {LANES.map(([lane, name, meaning]) => {
        const sources = data.sources.filter((s) => s.lane === lane);
        return sources.length > 0 && (
          <section key={name} className="sec">
            <h2>{name}</h2><p className="m" style={{ margin: "6px 0 20px" }}>{meaning}</p>
            <Table label={name} head={[["Source", "40%"], ["Publisher", "35%"], ["How it is read"]]}>
              {sources.map((s) => <Row key={s.id}><Head><Outside href={s.url}>{s.name}</Outside>{s.is_new && <i className="s m"> New source</i>}</Head><Cell name="Publisher">{s.publisher}</Cell><Cell name="How it is read">{ROUTES[s.route]}</Cell></Row>)}
            </Table>
          </section>
        );
      })}
    </Page>
  );
}
