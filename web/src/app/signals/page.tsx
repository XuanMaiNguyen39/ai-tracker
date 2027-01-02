import type { Metadata } from "next";
import { Clouds } from "../../components/clouds.tsx";
import { Foot, Header } from "../../components/shell.tsx";
import { Signals } from "../../components/signals.tsx";
import { Sky } from "../../components/sky.tsx";
import { getSaved } from "../../lib/read-saved.ts";
import { getSignals } from "../../lib/read-signals.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import { readView } from "../../lib/signals.ts";
import "../omr.css";
import "./signals.css";
import "../extra.css";

export const metadata: Metadata = { title: { absolute: "Signals | On My Radar" } };

export default async function SignalsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireOwner();
  const asked = await searchParams;
  const data = await getSignals(), saved = data ? await getSaved() : {};
  const header = <Header here="/signals" />;
  return (
    <div className="omr on-signals"><div className="pg">
      <main>{data ? <Signals {...data} saved={saved} header={header} sky={<Sky of="signals" />} sky2={<Sky of="signals" part={1} />} clouds={<Clouds from="#10161F" left={-450} />} first={readView(asked, data.signals, data.themes.map((t) => t.id))} />
        : <section className="op1 bn dk a1 a2 end"><Sky of="signals" />{header}<div className="w g"><div className="lead"><h1 className="h1">Signals</h1><p className="in">No signals yet. They arrive with the first monthly update.</p></div></div></section>}</main>
      <Foot />
    </div></div>
  );
}
