"use client";
import { useState } from "react";
import type { Takeaway } from "../lib/radar.ts";

const ROLES = [["consultant", "I’m a consultant"], ["engineer", "I’m an engineer"], ["student", "I’m a student"]] as const;

export function Takeaways({ takeaways }: { takeaways: (Takeaway & { theme: string })[] }) {
  const [role, setRole] = useState<string>("consultant");
  const t = takeaways.find((x) => x.reader === role);
  return (
    <>
      <div className="roles" role="group" aria-label="Your role">{ROLES.map(([id, words]) => <button key={id} type="button" aria-pressed={role === id} onClick={() => setRole(id)}>{words}</button>)}</div>
      <div aria-live="polite">{t ? (
        <div className="take">
          <div><p className="sf q">{t.sentence}</p><p className="sf next"><span>Do this next</span>{t.action}</p></div>
          <div><p className="sf number">{t.figure}</p><p>{t.figure_meaning}</p><p className="quiet">{t.source_line}</p><p className="quiet">Theme: {t.theme}</p></div>
        </div>
      ) : <p className="gap">No takeaway for this role this month.</p>}</div>
    </>
  );
}
