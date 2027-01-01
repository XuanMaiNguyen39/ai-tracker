import type { Metadata } from "next";
import { Ideas } from "../../components/ideas.tsx";
import { Clouds } from "../../components/clouds.tsx";
import { Foot, Header } from "../../components/shell.tsx";
import { Sky } from "../../components/sky.tsx";
import { TANGLE } from "../../components/tangle.ts";
import { getIdeas } from "../../lib/read-ideas.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import "../omr.css";
import "./ideas.css";
import "../extra.css";

export const metadata: Metadata = { title: { absolute: "Ideas | On My Radar" } };

export default async function IdeasPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  await requireOwner();
  const { step } = await searchParams;
  const data = await getIdeas();
  const sky = <Sky of="ideas" />, header = <Header here="/ideas" />, clouds = <Clouds from="#10161F" low left={-500} />;
  const tangle = <g className="kn">{TANGLE.map((d) => <path key={d} d={d} fill="none" stroke="#F3F1E8" strokeOpacity=".5" />)}</g>;
  return (
    <div className="omr on-ideas"><div className="pg">
      <main>{data.signals.length ? <Ideas {...data} {...{ header, sky, clouds, tangle }} step={/^[1-7]$/.test(step ?? "") ? Number(step) : 0} />
        : <><section className="op1 bn dk wk a1 a2 end">{sky}{header}<div className="w g"><div><h1 className="h1">Ideas</h1><p className="in">No ideas yet. They arrive with the first monthly update.</p></div></div></section>{clouds}</>}</main>
      <Foot />
    </div></div>
  );
}
