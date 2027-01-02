// The stars that circle while a page opens, and the radar's two rings. All of it is one picture, no bigger than the window:
// as eight large moving layers it used so much graphics memory that a browser could leave parts of the page out.
// The page's styles still say where the middle is, how far the stars are tilted and when they fade: ".swl" marks the place.
import { useEffect, useRef } from "react";
import { isStill } from "./motion.tsx";

type Band = [width: number, strength: number, path: string][];
/** Seconds for one turn, and how bright a band is once the rings start: each fades a little after the one inside it. */
const TURN = [14, 20, 28, 38, 50, 64], LOW = [0.12, 0.12, 0.12, 0.14, 0.16, 0.2];
const REACH = 880, RING = 780, MOST_PIXELS = 6e6;
const part = (from: number, long: number, now: number) => Math.max(0, Math.min(1, (now - from) / long));
let stars: Promise<Band[]> | undefined;

export function Swirl({ rings = false }: { rings?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!, ctx = el.getContext("2d"), page = el.parentElement!;
    const middle = page.querySelector<HTMLElement>(".swl");
    if (!ctx || !middle) return;
    let frame = 0, last = 0, time = 0, came = 0, pulse = 0, gone = false;
    let bands: { width: number; strength: number; path: Path2D }[][] = [];
    const size = () => {
      const { clientWidth: w, clientHeight: h } = el, scale = Math.min(devicePixelRatio, 2, Math.sqrt(MOST_PIXELS / (w * h || 1)));
      el.width = Math.round(w * scale); el.height = Math.round(h * scale);
    };
    const draw = (ms: number) => {
      frame = requestAnimationFrame(draw);
      if (!isStill()) time += last ? Math.min(ms - last, 100) / 1000 : 0;
      last = ms;
      if (bands.length && !came) came = time || 0.001;
      if (!pulse && page.classList.contains("a2")) pulse = time;
      const box = el.getBoundingClientRect(), at = middle.getBoundingClientRect(), style = getComputedStyle(middle);
      const x = at.left - box.left, y = at.top - box.top, scale = el.width / (box.width || 1);
      const tilt = new DOMMatrix(style.transform === "none" ? undefined : style.transform), wide = Math.max(1, x / REACH, (box.width - x) / REACH);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, el.width, el.height);
      const shown = Number(style.opacity) * (came ? part(came, 0.8, time) : 0);
      ctx.strokeStyle = "#DDE3E9"; ctx.lineCap = "round";
      if (shown) bands.forEach((band, n) => {
        const dim = rings && pulse ? 1 - (1 - LOW[n]!) * part(pulse + 0.12 + n * 0.17, 0.5, time) : 1;
        ctx.setTransform(new DOMMatrix([scale, 0, 0, scale, x * scale, y * scale]).multiply(tilt).scale(wide).rotate((time / TURN[n]!) * 360).translate(-900, -900));
        for (const { width, strength, path } of band) { ctx.globalAlpha = shown * dim * strength; ctx.lineWidth = width; ctx.stroke(path); }
      });
      if (rings && pulse) for (const wait of [0, 0.35]) {
        const p = part(pulse + wait, 2.2, time), grown = 1 - (1 - p) ** 2.6;
        if (p <= 0 || p >= 1) continue;
        ctx.setTransform(scale, 0, 0, scale, x * scale, y * scale);
        ctx.globalAlpha = 1 - grown; ctx.lineWidth = 3 * (0.05 + 0.95 * grown); ctx.strokeStyle = "#5CC09B";
        ctx.beginPath(); ctx.arc(0, 0, RING * (0.05 + 0.95 * grown), 0, 2 * Math.PI); ctx.stroke();
      }
    };
    size();
    addEventListener("resize", size);
    stars ??= fetch("/swirl/stars.json").then((r) => { if (!r.ok) throw new Error(); return r.json(); });
    // Without its stars the opening still plays
    stars.then((list) => { if (!gone) bands = list.map((band) => band.map(([width, strength, path]) => ({ width, strength, path: new Path2D(path) }))); }).catch(() => { stars = undefined; });
    frame = requestAnimationFrame(draw);
    return () => { gone = true; cancelAnimationFrame(frame); removeEventListener("resize", size); };
  }, [rings]);
  return <canvas ref={canvas} className="swc" aria-hidden="true" />;
}
