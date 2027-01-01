"use client";
// Two small helpers for movement: the button that stops everything that loops, and the opening each page plays once.
import { useEffect, useLayoutEffect, useRef, useState } from "react";

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;
const KEY = "radar-still";
/** Sent to the page whenever "Pause motion" or "Resume motion" is pressed. */
export const STILL = "motion-change";
export const isStill = () => document.documentElement.classList.contains("still");

/** Stops the stars, meteors, clouds and pulses on every page, and remembers the choice for this visit. */
export function Motion() {
  const [still, setStill] = useState(false);
  const show = (on: boolean) => { document.documentElement.classList.toggle("still", on); setStill(on); dispatchEvent(new Event(STILL)); };
  useBeforePaint(() => { try { show(sessionStorage.getItem(KEY) === "1"); } catch { /* storage is off, so the choice lasts for this page only */ } }, []);
  const press = () => { show(!still); try { sessionStorage.setItem(KEY, still ? "0" : "1"); } catch { /* as above */ } };
  return (
    <button type="button" className="pmb" onClick={press}>
      <i aria-hidden="true" className={still ? "go2" : ""} /><span>{still ? "Resume motion" : "Pause motion"}</span>
    </button>
  );
}

/** Runs as the page arrives, before anything is drawn: a page whose opening is about to play starts from its first moment, so the
    finished page never flashes up first. It sits at the top of the section that carries the opening's names. */
export const FirstMoment = ({ of }: { of: string }) => (
  <script dangerouslySetInnerHTML={{ __html: `try{if(sessionStorage.getItem(${JSON.stringify(of)})!=="1"&&!matchMedia("(prefers-reduced-motion: reduce)").matches){var s=document.currentScript.parentElement;s.className=s.className.replace(/ a1\\b.*$/," ")}}catch(e){}` }} />
);

/** Plays a page's opening once a visit. "times" are the milliseconds at which each step begins; the last one is the finished page.
    The server sends the finished page, so it is complete without JavaScript. Scrolling or Skip ends the opening at once. */
export function useOpening(key: string, times: number[], skip = false) {
  const last = times.length;
  const [step, setStep] = useState(last);
  /** Counts the plays, so a drawing can start again from nothing. */
  const [runs, setRuns] = useState(0);
  const timers = useRef<number[]>([]);
  const finish = () => { timers.current.forEach(clearTimeout); timers.current = []; setStep(last); };
  const play = () => {
    finish();
    if (calm()) return;
    setStep(0);
    setRuns((n) => n + 1);
    timers.current = times.map((ms, n) => window.setTimeout(() => setStep(n + 1), ms));
  };
  useBeforePaint(() => {
    let seen = true;
    try { seen = sessionStorage.getItem(key) === "1"; sessionStorage.setItem(key, "1"); } catch { /* storage is off, so the page simply starts finished */ }
    if (!seen && !skip) play();
    return () => timers.current.forEach(clearTimeout);
  }, []);
  const playing = step < last;
  useEffect(() => {
    if (!playing) return;
    const from = scrollY;
    const moved = () => { if (Math.abs(scrollY - from) > 60) finish(); };
    addEventListener("scroll", moved, { passive: true });
    return () => removeEventListener("scroll", moved);
  }, [playing]);
  /** The design's names for how far the opening is: a1, a2 and so on, then "end". */
  const names = `${Array.from({ length: step }, (_, i) => `a${i + 1}`).join(" ")}${playing ? "" : " end"}`;
  return { step, runs, names, done: !playing, finish, play: () => { scrollTo({ top: 0, behavior: "instant" }); play(); } };
}
