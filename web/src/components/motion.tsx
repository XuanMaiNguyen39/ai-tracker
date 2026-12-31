"use client";
// Two small helpers for movement: the button that stops everything that loops, and the opening each page plays once.
import { useEffect, useLayoutEffect, useRef, useState } from "react";

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;
const KEY = "radar-still";

/** Stops the stars, meteors, clouds and pulses on every page, and remembers the choice for this visit. */
export function Motion() {
  const [still, setStill] = useState(false);
  const show = (on: boolean) => { document.documentElement.toggleAttribute("data-still", on); setStill(on); };
  useBeforePaint(() => { try { show(sessionStorage.getItem(KEY) === "1"); } catch { /* storage is off, so the choice lasts for this page only */ } }, []);
  const press = () => { show(!still); try { sessionStorage.setItem(KEY, still ? "0" : "1"); } catch { /* as above */ } };
  return (
    <button type="button" className="motion" aria-label={still ? "Resume motion" : "Pause motion"} onClick={press}>
      <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24"><path d={still ? "M6 3l15 9-15 9z" : "M5 3h5v18H5zM14 3h5v18h-5z"} fill="currentColor" /></svg>
      <span>{still ? "Resume motion" : "Pause motion"}</span>
    </button>
  );
}

/** Plays a page's opening once a visit. "times" are the milliseconds at which each step begins; the last one is the finished page.
    The server sends the finished page, so it is complete without JavaScript. Scrolling or Skip ends the opening at once. */
export function useOpening(key: string, times: number[], skip = false) {
  const last = times.length;
  const [step, setStep] = useState(last);
  const timers = useRef<number[]>([]);
  const finish = () => { timers.current.forEach(clearTimeout); timers.current = []; setStep(last); };
  const play = () => {
    finish();
    if (calm()) return;
    setStep(0);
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
  return { step, done: !playing, finish, play: () => { scrollTo({ top: 0, behavior: "instant" }); play(); } };
}
