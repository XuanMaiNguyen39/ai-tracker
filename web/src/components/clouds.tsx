import type { CSSProperties, ReactNode } from "react";
import { Trail } from "./trail.tsx";

/** The way from the night sky down to the white page, or back up. Three pictures drift at different speeds. */
export const Clouds = ({ from, up, low, left, line, children }: { from?: string; up?: boolean; low?: boolean; left?: number; line?: boolean; children?: ReactNode }) => (
  <div className={`bld nimb${up ? " nup" : ""}${low ? " nlo" : ""}`} style={from ? ({ "--ngt": from } as CSSProperties) : undefined}>
    <div className="ncv" style={left ? { left } : undefined} aria-hidden="true">{[0, 1, 2].map((n) => <span key={n} className={`ns${n}`}><i className={`nc${n}`} /></span>)}</div>
    {line && <Trail high={400} />}{children}
  </div>
);
