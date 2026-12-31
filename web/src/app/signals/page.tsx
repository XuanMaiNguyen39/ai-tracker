import type { Metadata } from "next";
import { Header, Foot } from "../../components/shell.tsx";
import { Signals } from "../../components/signals.tsx";
import { getSignals } from "../../lib/read-signals.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import "../omr.css";
import "./signals.css";

export const metadata: Metadata = { title: { absolute: "Signals | On My Radar" } };

export default async function SignalsPage({ searchParams }: { searchParams: Promise<{ theme?: string; signal?: string }> }) {
  await requireOwner();
  const { theme, signal } = await searchParams;
  const data = await getSignals();
  if (!data) return <div className="omr signals"><main><section className="first-view" data-done><Header here="/signals" /><div className="w"><h1>Signals</h1><p>No signals yet. They arrive with the first monthly update.</p></div></section></main></div>;
  return (
    <div className="omr signals">
      <main><Signals {...data} header={<Header here="/signals" />} theme={data.themes.some((t) => t.id === theme) ? theme : undefined} signal={data.signals.some((s) => s.id === signal) ? signal : undefined} /></main>
      <Foot>Scores are our own judgement, not facts.</Foot>
    </div>
  );
}
