// What every On My Radar page shares: the logo and menu, the clouds and the last line. The names of the styles are the approved design's.
import Link from "next/link";
import { Motion } from "./motion.tsx";
import { LETTERS } from "./wordmark.ts";

const MENU = [["/radar", "Radar", "The big picture"], ["/signals", "Signals", "News and proof behind it"], ["/ideas", "Ideas", "What you could build"], ["/skills", "Skills", "What to learn next"], ["/desk", "Desk", "For the owner"]] as const;

/** On the Radar page the logo is the page's title. Elsewhere it is small and leads home. The desk has nothing that moves, so no button to stop it. */
export function Header({ here, motion = true }: { here: string; motion?: boolean }) {
  return (
    <header className="hd w">
      {here === "/radar" ? <h1 className="ttl" aria-label="On My Radar"><span className="wd" aria-hidden="true">On My Radar</span><span className="pg0" id="png"><Ping /></span></h1>
        : <Link href="/radar" prefetch={false} aria-label="On My Radar, home"><Logo /></Link>}
      {motion && <Motion />}
      <nav aria-label="Pages">{MENU.map(([to, name, what]) => <Link key={to} href={to} prefetch={false} aria-current={to === here ? "page" : undefined}><span>{name}</span><small>{what}</small></Link>)}</nav>
    </header>
  );
}

const ARCS = "M169.3 94.3A70 70 0 0 0 30.7 94.3M193.5 94.2A94 94 0 0 0 6.5 94.2", BODY = "M50 104a50 50 0 0 1 100 0v28q0 16-16 16h-68q-16 0-16-16z";
const Ping = () => (
  <svg viewBox="0 0 200 152" aria-hidden="true">
    <path d={ARCS} fill="none" stroke="var(--ping-ink)" strokeWidth="7" strokeLinecap="round" /><path d={BODY} fill="var(--ping-ink)" />
    <g className="pe"><ellipse cx="94" cy="88" rx="7.5" ry="13" fill="var(--ping-bg)" /><ellipse cx="125" cy="88" rx="7.5" ry="13" fill="var(--ping-bg)" /></g>
    <circle className="pd" cx="152.6" cy="26.1" r="16" fill="var(--ping-dot)" stroke="var(--ping-bg)" strokeWidth="8" paintOrder="stroke" />
  </svg>
);
const Logo = () => (
  <svg height="34" width="200" viewBox="0 0 896 152" aria-hidden="true">
    <path d={ARCS} fill="none" stroke="var(--ping-ink)" strokeWidth="7" strokeLinecap="round" /><path d={BODY} fill="var(--ping-ink)" />
    <g className="ping-eyes"><ellipse className="ping-eye" cx="94" cy="88" rx="7.5" ry="13" fill="var(--ping-bg)" /><ellipse className="ping-eye" cx="125" cy="88" rx="7.5" ry="13" fill="var(--ping-bg)" /></g>
    <circle className="ping-ripple" cx="152.6" cy="26.1" r="16" fill="none" stroke="var(--ping-dot)" strokeWidth="4" opacity="0" />
    <circle className="ping-dot" cx="152.6" cy="26.1" r="16" fill="var(--ping-dot)" stroke="var(--ping-bg)" strokeWidth="8" paintOrder="stroke" />
    <path d={LETTERS} fill="var(--ping-ink)" />
  </svg>
);

export const Foot = () => <footer className="w ft mu sm"><p>Text on this site is written by AI and not yet checked by a person.</p></footer>;
