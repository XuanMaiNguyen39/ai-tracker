"use client";
// The green guide line that draws itself as the page scrolls, and the headings and cards that come into focus beside it.
import { useEffect } from "react";
import { calm } from "./motion.tsx";

/** One stretch of the line: "v" goes straight down, "y" branches from the middle to several cards, "m" brings them back together. */
export const Trail = ({ kind = "v", to = 1, high }: { kind?: "v" | "y" | "m"; to?: number; high: number }) => <div className="jn" data-k={kind} data-n={to} style={{ height: high }} aria-hidden="true" />;

const SVG = "http://www.w3.org/2000/svg";
const add = (to: Element, tag: string, set: Record<string, string | number>) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(set)) e.setAttribute(k, String(v)); return to.appendChild(e); };

/** Draws every line on the page and moves it with the scroll. With less movement asked for, each line is simply complete. */
export function FollowScroll({ rising }: { rising: string }) {
  useEffect(() => {
    const still = calm() || innerHeight > 1400;
    const page = document.querySelector(".pg")!;
    const boxes = [...document.querySelectorAll<HTMLElement>(".jn")];
    const cards = [...document.querySelectorAll<HTMLElement>(rising)];
    for (const e of cards) e.classList.add("rvl");
    const rise = [...document.querySelectorAll<HTMLElement>(".cn"), ...cards], inTurn = [...(document.getElementById("hr")?.children ?? [])] as HTMLElement[];
    type Line = { path: SVGPathElement; long: number; ring: SVGElement; dot: SVGElement };
    let drawn: { box: HTMLElement; lines: Line[] }[] = [];

    const follow = () => {
      const view = innerHeight;
      for (const { box, lines } of drawn) {
        const { top, height } = box.getBoundingClientRect();
        const part = still ? 1 : Math.max(0, Math.min(1, (view * 0.66 - top) / height));
        for (const { path, long, ring, dot } of lines) {
          path.style.strokeDashoffset = String(long * (1 - part));
          const { x, y } = path.getPointAtLength(long * part);
          for (const e of [ring, dot]) { e.setAttribute("cx", String(x)); e.setAttribute("cy", String(y)); }
          dot.style.opacity = part > 0 ? "1" : "0";
          dot.setAttribute("r", part < 1 ? "7" : "4.5");
          ring.style.opacity = part > 0 && part < 1 ? "1" : "0";
        }
      }
      if (still) return;
      for (const e of rise) if (!e.dataset.on && e.getBoundingClientRect().top < view * 0.8) e.dataset.on = "1";
      const first = inTurn[0]?.getBoundingClientRect().top ?? Infinity;
      inTurn.forEach((e, n) => { if (first < view * (0.72 - 0.055 * n)) e.dataset.on = "1"; });
    };
    const draw = () => {
      drawn = boxes.map((box) => {
        box.replaceChildren();
        const w = box.clientWidth, h = box.clientHeight, kind = box.dataset.k, c = w / 2;
        const count = innerWidth <= 900 || kind === "v" ? 1 : Number(box.dataset.n);
        const svg = add(box, "svg", { viewBox: `0 0 ${w} ${h}` });
        const lines = Array.from({ length: count }, (_, i): Line => {
          const x = count === 1 ? c : (w * (i + 0.5)) / count;
          const d = count === 1 ? `M${c} 0V${h}` : kind === "m" ? `M${x} 0C${x} ${h * 0.6} ${c} ${h * 0.35} ${c} ${h}` : `M${c} 0C${c} ${h * 0.6} ${x} ${h * 0.35} ${x} ${h}`;
          add(svg, "path", { d, class: "gh" });
          const path = add(svg, "path", { d }) as SVGPathElement, long = path.getTotalLength();
          path.style.strokeDasharray = String(long);
          return { path, long, ring: add(svg, "circle", { r: 12, class: "hl" }), dot: add(svg, "circle", { r: 7 }) };
        });
        return { box, lines };
      });
      follow();
    };
    // The cards wait out of focus from the start, instead of visibly going out of focus first
    if (!still) { for (const e of rise) e.style.transition = "none"; page.classList.add("flow"); void (page as HTMLElement).offsetHeight; for (const e of rise) e.style.transition = ""; }
    draw();
    addEventListener("scroll", follow, { passive: true });
    addEventListener("resize", draw);
    return () => { page.classList.remove("flow"); removeEventListener("scroll", follow); removeEventListener("resize", draw); };
  }, [rising]);
  return null;
}
