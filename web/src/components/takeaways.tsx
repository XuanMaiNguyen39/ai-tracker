"use client";
import { useState } from "react";
import { keepInAddress } from "../lib/address.ts";
import type { Takeaway } from "../lib/radar.ts";

const ROLES = [["consultant", "I’m a consultant"], ["engineer", "I’m an engineer"], ["student", "I’m a student"]] as const;
const THINGS = ["leader", "advert", "firm", "business", "company", "worker", "developer"];

export function Takeaways({ takeaways, first }: { takeaways: Takeaway[]; /** From the address. */ first?: string }) {
  const [role, setChosen] = useState<string>(ROLES.some(([id]) => id === first) ? first! : "consultant");
  const setRole = (id: string) => { setChosen(id); keepInAddress({ role: id }); };
  const t = takeaways.find((x) => x.reader === role);
  return (
    <>
      <div className="rt" role="group" aria-label="Your role">{ROLES.map(([id, words]) => <button key={id} type="button" aria-pressed={role === id} onClick={() => setRole(id)} style={{ background: role === id ? "#F3F1E8" : "transparent", color: role === id ? "#141B26" : "#F3F1E8" }}>{words}</button>)}</div>
      {t ? (
        <div className="tkg" key={role}>
          <div><p className="sf q">{t.sentence}</p><p className="do"><span className="mu">Do this next</span>{t.action}</p></div>
          <div><p className="n">{t.figure}</p><p style={{ fontSize: 17, lineHeight: 1.5, marginTop: 16 }}>{t.figure_meaning}</p><Hundred figure={t.figure} meaning={t.figure_meaning} /><p className="mu sm">{t.source_line}</p></div>
        </div>
      ) : <p className="tkg">No takeaway for this role this month.</p>}
    </>
  );
}

/** A percentage as dots: that many in a hundred, or, for a gain such as 14–15%, that many on top of a hundred. */
function Hundred({ figure, meaning }: { figure: string; meaning: string }) {
  const found = figure.match(/^(\d+(?:\.\d+)?)(?:[–-](\d+))?%$/);
  if (!found || Number(found[1]) > 100) return null;
  const from = Number(found[1]), to = found[2] ? Number(found[2]) : null, gain = to !== null;
  const green = gain ? Math.floor(from) : Math.ceil(from), count = gain ? 100 + to : 100;
  const thing = THINGS.find((x) => new RegExp(`\\b${x.replace(/y$/, "(y|ie)")}(e?s)?\\b`).test(meaning));
  return (
    <>
      <svg aria-hidden="true" className="hu" viewBox={`0 0 240 ${Math.ceil(count / 20) * 12}`}>{Array.from({ length: count }, (_, i) => {
        const at = { cx: 6 + (i % 20) * 12, cy: 6 + Math.floor(i / 20) * 12 };
        if (gain && i >= 100 + green) return <circle key={i} {...at} r="3.6" fill="none" stroke="#5CC09B" strokeWidth="1.5" />;
        const on = gain ? i >= 100 : i < green;
        return <circle key={i} {...at} r="4.3" fill={on ? "#5CC09B" : "#FFFFFF"} fillOpacity={on ? 1 : 0.24} />;
      })}</svg>
      <p className="mu sm">{gain ? `Pale dots: 100 without it. Green: the extra ${from} to ${to}.` : `Each dot is one ${thing ?? "case"} in a hundred${green === from ? "" : `, rounded up to ${green}`}.`}</p>
    </>
  );
}
