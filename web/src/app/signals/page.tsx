import type { Metadata } from "next";
import { Clouds } from "../../components/clouds.tsx";
import { Foot, Header } from "../../components/shell.tsx";
import { Signals } from "../../components/signals.tsx";
import { Sky } from "../../components/sky.tsx";
import { getSignals } from "../../lib/read-signals.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import "../omr.css";
import "./signals.css";
import "../extra.css";

export const metadata: Metadata = { title: { absolute: "Signals | On My Radar" } };

export default async function SignalsPage({ searchParams }: { searchParams: Promise<{ theme?: string; signal?: string }> }) {
  await requireOwner();
  const { theme, signal } = await searchParams;
  const data = await getSignals();
  const header = <Header here="/signals" />;
  return (
    <div className="omr on-signals"><div className="pg">
      <main>{data ? <Signals {...data} header={header} sky={<Sky of="signals" />} sky2={<Sky of="signals" part={1} />} clouds={<Clouds from="#10161F" left={-450} />} theme={data.themes.some((t) => t.id === theme) ? theme : undefined} signal={data.signals.some((s) => s.id === signal) ? signal : undefined} />
        : <section className="op1 bn dk a1 a2 end"><Sky of="signals" />{header}<div className="w g"><div className="lead"><h1 className="h1">Signals</h1><p className="in">No signals yet. They arrive with the first monthly update.</p></div></div></section>}</main>
      <Foot />
    </div></div>
  );
}
