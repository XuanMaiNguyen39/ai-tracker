import type { Metadata } from "next";
import { Ideas } from "../../components/ideas.tsx";
import { Clouds, Foot, Header } from "../../components/shell.tsx";
import { getIdeas } from "../../lib/read-ideas.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import "../omr.css";
import "./ideas.css";

export const metadata: Metadata = { title: { absolute: "Ideas | On My Radar" } };

export default async function IdeasPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  await requireOwner();
  const { step } = await searchParams;
  const data = await getIdeas();
  if (!data.signals.length) return <div className="omr ideas"><main><section className="first-view" data-done><Header here="/ideas" /><div className="w empty"><h1>Ideas</h1><p>No ideas yet. They arrive with the first monthly update.</p></div></section><Clouds /></main><Foot /></div>;
  return (
    <div className="omr ideas">
      <main><Ideas {...data} header={<Header here="/ideas" />} step={/^[1-7]$/.test(step ?? "") ? Number(step) : 0} /></main>
      <Foot>Scores are our own judgement, not facts.</Foot>
    </div>
  );
}
