// What every On My Radar page shares: the logo and menu, the night sky, the clouds and the last line.
import Link from "next/link";
import type { CSSProperties } from "react";
import { Motion } from "./motion.tsx";

const MENU = [["/radar", "Radar", "The big picture"], ["/signals", "Signals", "News and proof behind it"], ["/ideas", "Ideas", "What you could build"], ["/skills", "Skills", "What to learn next"], ["/desk", "Desk", "For the owner"]] as const;

/** On the Radar page the logo is the page's title. Elsewhere it is small and leads home. */
export function Header({ here }: { here: string }) {
  const logo = <><span className="sf">On My Radar</span><Ping /></>;
  return (
    <header className="w head">
      {here === "/radar" ? <h1 className="logo big">{logo}</h1> : <Link className="logo" href="/radar" prefetch={false}>{logo}</Link>}
      <Motion />
      <nav aria-label="Main">{MENU.map(([to, name, what]) => <Link key={to} href={to} prefetch={false} aria-current={to === here ? "page" : undefined}><span>{name}</span><small>{what}</small></Link>)}</nav>
    </header>
  );
}

const Ping = () => (
  <svg className="ping" viewBox="0 0 200 152" aria-hidden="true">
    <path d="M169.3 94.3A70 70 0 0 0 30.7 94.3M193.5 94.2A94 94 0 0 0 6.5 94.2" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
    <path d="M50 104a50 50 0 0 1 100 0v28q0 16-16 16h-68q-16 0-16-16z" fill="#fff" />
    <ellipse cx="94" cy="88" rx="7.5" ry="13" fill="#05070a" /><ellipse cx="125" cy="88" rx="7.5" ry="13" fill="#05070a" />
    <circle cx="152.6" cy="26.1" r="16" fill="var(--guide)" stroke="#05070a" strokeWidth="8" paintOrder="stroke" />
  </svg>
);

/** Fixed places from a sum, so the server and the browser draw the same sky. */
const at = (n: number, k: number) => (((Math.sin(n * k) * 43758.5453) % 1) + 1) % 1;
// Left, top, length, brightness, start in seconds. The shower lasts about nine seconds, then the sky is quiet for nine.
const METEORS = [[44, 15, 208, .78, 1.8], [82, 25, 238, .97, 1.9], [30, 38, 215, .75, 2.8], [66, 6, 140, .87, 3.1], [16, 14, 165, .88, 3.9], [89, 20, 142, .63, 4.6], [39, 32, 170, .65, 5.5], [79, 40, 137, .67, 5.9], [29, 19, 254, .69, 6.4], [64, 4, 203, .93, 7.2], [47, -3, 259, .83, 8.2], [71, 10, 184, .62, 9.7]];

export const Sky = ({ seed = 1 }: { seed?: number }) => (
  <div className="sky" aria-hidden="true">
    <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">{Array.from({ length: 170 }, (_, n) => (
      <circle key={n} className={n % 11 ? undefined : "twinkle"} cx={Math.round(at(n + seed, 12.9898) * 1600)} cy={Math.round(at(n + seed, 78.233) * 900)} r={n % 11 ? (n % 5 ? 0.7 : 1.1) : 1.5} opacity={n % 5 ? 0.4 : 0.65} style={n % 11 ? undefined : { animationDelay: `-${(n % 6) + 0.5}s` }} />
    ))}</svg>
    <div className="meteors">{METEORS.map(([x, y, long, bright, start]) => <i key={start} style={{ left: `${x}%`, top: `${y}%`, "--long": `${long}px`, "--bright": bright, animationDelay: `${start}s` } as CSSProperties}><b /></i>)}</div>
  </div>
);

/** The way from the night sky down to the white page, or back up. Three pictures drift at different speeds. */
export const Clouds = ({ from = "#10161f", up = false, line = false }: { from?: string; up?: boolean; line?: boolean }) => (
  <div className={up ? "clouds up" : "clouds"} style={{ "--from": from } as CSSProperties} aria-hidden="true">
    <div>{[0, 1, 2].map((n) => <span key={n} className={`layer${n}`}><i /></span>)}</div>
    {line && <Thread />}
  </div>
);

/** The green guide line. Its dot travels down as the page scrolls; without motion the line is simply there. */
export const Thread = () => <span className="thread" aria-hidden="true"><i /></span>;

export const Foot = ({ children }: { children?: React.ReactNode }) => <footer className="w foot"><p>Text on this site is written by AI and not yet checked by a person. {children}</p></footer>;
