// The night sky of each page, as the approved design draws it. Only the server draws it, so it adds nothing to the browser's code.
import type { CSSProperties } from "react";
import { STARS } from "./stars.ts";

const dots = (list: string) => list.split(" ").reduce((d, n, i) => d + (i % 2 ? ` ${n}h.01` : `M${n}`), "");

export function Sky({ of, part = 0 }: { of: string; part?: number }) {
  const sky = STARS[of]![part]!;
  return (
    <div className="sky" aria-hidden="true">
      <svg className="sts" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
        <g fill="none" stroke="#fff" strokeLinecap="round"><path d={dots(sky.far)} strokeWidth="1.3" strokeOpacity=".38" /><path d={dots(sky.near)} strokeWidth="2.1" strokeOpacity=".62" /></g>
        <g fill="#fff" className={of === "desk" || of === "sources" ? undefined : "twk"}>{sky.twinkle.map(([x, y, wait, long]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.5" style={{ animationDelay: `${wait}s`, animationDuration: `${long}s` }} />)}</g>
      </svg>
      {sky.meteors.length > 0 && <div className="mts">{sky.meteors.map(([x, y, long, bright, wait]) => <i key={wait} style={{ left: `${x}%`, top: `${y}%`, "--w": `${long}px`, "--o": bright, animationDelay: `${wait}s` } as CSSProperties}><b /></i>)}</div>}
    </div>
  );
}
