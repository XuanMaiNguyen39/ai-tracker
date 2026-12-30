"use client";
// Links the map and the list of insights: choosing a point opens its insight, and scrolling the list marks its point.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Reader } from "../lib/words.ts";

export type Point = { id: string; name: string; title: string; points: number; label: string; result: number; proof: number };
export type Insight = { id: string; title: string; points: number; headline: string; marks: ReactNode; advice: Record<Reader, ReactNode>; body: ReactNode };

const RESULT = ["Nothing shown", "Time saved", "Operating measure", "Function cost", "Company profit"];
const PROOF = ["Opinion", "Vendor claim", "Survey or own estimate", "Measured result", "Independent study"];
const LEVELS = [0, 1, 2, 3, 4];

export function EvidenceMap({ title, points, insights, first, firstReader, readers, legend, notes, table, empty }: {
  title: ReactNode; points: Point[]; insights: Insight[]; first: string; firstReader: Reader; readers: [Reader, string][]; legend: ReactNode; notes: ReactNode; table: ReactNode; empty: ReactNode;
}) {
  const [open, setOpen] = useState(first);
  const [near, setNear] = useState(first);
  const [reader, setReader] = useState(firstReader);
  const [asTable, setAsTable] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const lock = useRef(0); // while a choice scrolls into view, scrolling must not change the marked point

  const remember = (name: string, value: string) => {
    const address = new URL(window.location.href);
    if (value) address.searchParams.set(name, value);
    else address.searchParams.delete(name);
    window.history.replaceState(null, "", address);
  };
  const card = (id: string) => list.current?.querySelector<HTMLElement>(`[data-card="${id}"]`);
  const show = (id: string, smooth = true) => requestAnimationFrame(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    card(id)?.scrollIntoView({ block: "start", behavior: smooth && !still ? "smooth" : "auto" });
  });
  const choose = (id: string, fromMap: boolean) => {
    const close = !fromMap && open === id;
    lock.current = Date.now() + 900;
    setOpen(close ? "" : id);
    setNear(id);
    remember("item", close ? "" : id);
    if (!close) show(id);
  };

  useEffect(() => {
    if (new URL(window.location.href).searchParams.has("item") && first !== insights[0]?.id) {
      lock.current = Date.now() + 900;
      show(first, false);
    }
    const follow = () => {
      if (Date.now() < lock.current || !list.current || !area.current) return;
      const wide = getComputedStyle(list.current).overflowY === "auto";
      const top = wide ? list.current.getBoundingClientRect().top : area.current.getBoundingClientRect().bottom;
      let found = insights[0]?.id;
      for (const { id } of insights) if ((card(id)?.getBoundingClientRect().top ?? Infinity) <= top + 90) found = id;
      if (found) setNear(found);
    };
    window.addEventListener("scroll", follow, { capture: true, passive: true });
    return () => window.removeEventListener("scroll", follow, { capture: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the insights never change while the page is open
  }, []);

  const square = (result: number, proof: number) => {
    const here = points.filter((p) => p.result === result && p.proof === proof);
    if (here.length > 3) {
      const marked = here.find((p) => p.id === near);
      return <button type="button" className="pt" aria-pressed={Boolean(marked)} aria-label={`${here.length} here. Show these insights, starting with ${here[0]!.title}`} onClick={() => choose(here[0]!.id, true)}><span className={`dot ${here[0]!.label}`} /><span>{here.length}<span className="nm"> here</span></span></button>;
    }
    const crowded = here.length > 1; // on a phone a square is too narrow for two points, so it shows a count
    const total = crowded && <button key="all" type="button" className="pt few" aria-pressed={here.some((p) => p.id === near)} aria-label={`${here.length} here. Show these insights, starting with ${here[0]!.title}`} onClick={() => choose(here[0]!.id, true)}><span className={`dot ${here[0]!.label}`} /><span className="m">{here.length} here</span></button>;
    return [total, ...here.map((p) => (
      <button key={p.id} type="button" className={crowded ? "pt nm" : "pt"} aria-pressed={near === p.id} aria-label={`${p.name} ${p.points}. Show insight: ${p.title}, ${p.points} of 100, ${p.label}`} onClick={() => choose(p.id, true)}>
        <span className={`dot ${p.label}`} /><span><span className="nm">{p.name} </span><span className="m">{p.points}</span></span>
      </button>
    ))];
  };

  return (
    <>
      <div className="spread" style={{ alignItems: "flex-end" }}>
        {title}
        <div role="group" aria-label="Read as" className="tabs">
          <span className="m nm" style={{ alignSelf: "center" }}>Read as</span>
          {readers.map(([value, name]) => <button key={value} type="button" aria-pressed={reader === value} onClick={() => { setReader(value); remember("reader", value); }}>{name}</button>)}
        </div>
      </div>
      {!points.length ? empty : (
        <div className="body">
          <section className="map" aria-label="Evidence map" ref={area}>
            <div className="s spread" style={{ marginBottom: 10 }}><span><strong>Result,</strong> what moved</span><span className="nm on">{legend}</span></div>
            {asTable ? <div style={{ flex: 1, overflow: "auto", minHeight: 0 }}>{table}</div> : (
              <>
                <div className="grid">
                  {[...LEVELS].reverse().map((result, row) => [
                    <div key={`r${result}`} className="ax" style={{ gridArea: `${row + 1}/1` }}>{result}<span className="nm m"> {RESULT[result]}</span></div>,
                    ...LEVELS.map((proof) => (
                      <div key={`${result}${proof}`} style={{ gridArea: `${row + 1}/${proof + 2}` }}
                        className={`cell${proof === 0 ? " x0" : ""}${result === 0 ? " y0" : ""}${proof === 3 && result >= 2 ? " gl" : ""}${proof >= 3 && result === 2 ? " gb" : ""}`}>
                        {proof === 3 && result === 4 && <span className="s nm may">Gold is possible here</span>}
                        {square(result, proof)}
                      </div>
                    )),
                  ])}
                  {LEVELS.map((proof) => <div key={proof} className="ax b" style={{ gridArea: `6/${proof + 2}` }}>{proof}<span className="nm m"><br />{PROOF[proof]}</span></div>)}
                </div>
                <p className="s" style={{ marginTop: 8, textAlign: "right" }}><strong>Proof,</strong> how we know</p>
              </>
            )}
            <div className="nm">{notes}<button type="button" className="link s" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>Show as a table</button></div>
          </section>
          <div className="list" ref={list}>
            <div className="pw">{notes}</div>
            {insights.map((i) => (
              <article key={i.id} data-card={i.id} className={`card${near === i.id ? " near" : ""}`}>
                <h2><button type="button" aria-expanded={open === i.id} onClick={() => choose(i.id, false)}>
                  <span className="m">{i.title}</span><span className="m"><span style={{ color: "var(--ink)" }}>{i.points}</span> of 100</span>
                  <span className="sf hd">{i.headline}</span><span aria-hidden="true" className="m sign">{open === i.id ? "−" : "+"}</span>
                </button></h2>
                <span className="st">{i.marks}</span>
                {readers.map(([value]) => <p key={value} className="advice" hidden={reader !== value}>{i.advice[value]}</p>)}
                <div className="open" hidden={open !== i.id}>{i.body}</div>
              </article>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
