"use client";
// Saving a signal: the star beside each one, the line that asks why, and the saved list at the end of the Signals page.
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { keepSignal } from "../app/signals/actions.ts";
import { CATEGORIES, REASONS, SAVED_AS, withChange, type Category, type Saved } from "../lib/saved.ts";

type Spot = "row" | "list";
type Named = { id: string; name: string };

const ICONS: Record<Category, string> = {
  star: "M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1L3.2 9.6l6.1-.8z",
  idea: "M9.2 17.2h5.6M10 20.6h4M12 3.2a6.2 6.2 0 0 0-3.7 11.2c.6.5.9 1.1.9 1.8v1h5.6v-1c0-.7.3-1.3.9-1.8A6.2 6.2 0 0 0 12 3.2z",
  proof: "M6 3.5h8.2L18.5 8v12.5H6zM9 13.2l2.2 2.2 4.2-4.6",
  no: "M7.2 4h9.3c.8 0 1.5.5 1.7 1.3l1.9 6.3c.4 1.2-.5 2.4-1.7 2.4h-4.6l.7 4.1c.2 1.2-.7 2.3-1.9 2.3L8.9 13.8H7.2zM7.2 4H3.8v9.8h3.4z",
};
const Icon = ({ of }: { of: Category }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[of]} /></svg>;

/** The saved list and every change to it. A change shows at once, and goes back if it cannot be kept. */
export function useSaved(first: Saved) {
  const [saved, setSaved] = useState(first);
  const [asking, setAsking] = useState("");
  /** The signal just taken off, so it can be put back. */
  const [gone, setGone] = useState<{ id: string; was: Category; spot: Spot } | null>(null);
  const [failed, setFailed] = useState<{ id: string; spot: Spot } | null>(null);
  const last = useRef<Record<string, number>>({});
  // A button that disappears hands the keyboard to the one that takes its place
  const focus = useRef("");
  useEffect(() => { if (focus.current) document.getElementById(focus.current)?.focus({ preventScroll: true }); focus.current = ""; });

  const change = async (id: string, category: Category | null, spot: Spot) => {
    const was = saved[id] ?? null, turn = (last.current[id] ?? 0) + 1;
    last.current[id] = turn;
    setSaved((now) => withChange(now, id, category));
    setFailed(null);
    setGone(category || !was ? null : { id, was, spot });
    if (!(await keepSignal(id, category).catch(() => false))) {
      if (last.current[id] !== turn) return; // a later press decides
      setSaved((now) => withChange(now, id, was)); setGone(null); setAsking(""); setFailed({ id, spot });
    }
  };
  return {
    saved, asking, gone, failed,
    press: (id: string) => { if (saved[id]) setAsking(asking === id ? "" : id); else { setAsking(id); void change(id, "star", "row"); } },
    choose: (id: string, category: Category) => { const back = saved[id] === category; if (!back) { setAsking(""); focus.current = `save-${id}`; } void change(id, back ? "star" : category, "row"); },
    remove: (id: string, spot: Spot) => { setAsking(""); focus.current = `undo-${spot}`; void change(id, null, spot); },
    undo: () => { if (!gone) return; focus.current = gone.spot === "row" ? `save-${gone.id}` : `off-${gone.id}`; void change(gone.id, gone.was, gone.spot); },
  };
}
export type Saving = ReturnType<typeof useSaved>;

/** The star beside a signal. Once saved, it shows the category and opens the question again. */
export function SaveButton({ s, saving }: { s: Named; saving: Saving }) {
  const as = saving.saved[s.id], words = !as ? "Save" : as === "star" ? "Saved" : SAVED_AS[as].name;
  return (
    <button type="button" id={`save-${s.id}`} className={as ? "mk on" : "mk"} aria-pressed={Boolean(as)} aria-expanded={saving.asking === s.id} aria-label={`${words}: ${s.name}`} onClick={() => saving.press(s.id)}>
      <Icon of={as ?? "star"} /><span>{words}</span></button>
  );
}

const Failed = () => <p className="sm said" role="alert">That change was not kept, so we put it back. Please try again.</p>;
const Undo = ({ name, spot, saving }: { name: string; spot: Spot; saving: Saving }) => <p className="said"><span role="status">{name} is off your list.</span> <button type="button" id={`undo-${spot}`} className="ln" onClick={saving.undo}>Undo</button></p>;

/** What opens under a signal: why it was saved, a way back after taking it off, or a failure. */
export function SaveLine({ s, saving }: { s: Named; saving: Saving }) {
  const as = saving.saved[s.id];
  return (
    <>
      {saving.failed?.id === s.id && saving.failed.spot === "row" && <Failed />}
      {saving.gone?.id === s.id && saving.gone.spot === "row" && <Undo name={s.name} spot="row" saving={saving} />}
      {as && saving.asking === s.id && (
        <div className="why" role="group" aria-label={`Why did you save ${s.name}?`}><p><strong>Saved.</strong> Why? You can skip this.</p>
          {REASONS.map((c) => <button key={c} type="button" className={as === c ? "mk on" : "mk"} aria-pressed={as === c} onClick={() => saving.choose(s.id, c)}><Icon of={c} /><span>{SAVED_AS[c].name}</span></button>)}
          <button type="button" className="ln" onClick={() => saving.remove(s.id, "row")}>Take it off my list</button></div>
      )}
    </>
  );
}

/** Every saved signal, whatever the month and filters above say. */
export function SavedList<T extends Named & { fact: string }>({ signals, saving, level, goTo }: { signals: T[]; saving: Saving; level: (s: T) => ReactNode; goTo: (s: T) => void }) {
  const { saved, gone, failed } = saving, back = gone?.spot === "list" ? gone : null;
  const open = (e: MouseEvent, s: T) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); goTo(s); };
  return (
    <section id="saved" className="sv" tabIndex={-1} aria-labelledby="saved-h"><div className="w">
      <h2 id="saved-h"><span className="k">4</span>Your saved signals</h2><p className="in">Kept for more thinking. Only you can see this list</p>
      {!signals.some((s) => saved[s.id]) && <p className="non">Nothing saved yet. Press the star beside any signal, and it appears here.</p>}
      {CATEGORIES.map((c) => {
        const group = signals.filter((s) => saved[s.id] === c || (back?.id === s.id && back.was === c));
        return group.length > 0 && (
          <div key={c} className="svg1"><h3><Icon of={c} />{SAVED_AS[c].name}</h3><p className="mu sm">{SAVED_AS[c].means}</p>
            <ul>{group.map((s) => (
              <li key={s.id}>{!saved[s.id] ? <Undo name={s.name} spot="list" saving={saving} /> : <>
                <div><strong>{s.name}</strong><small>{s.fact.replace(/\.$/, "")}</small></div>{level(s)}
                <p><a className="ln" href={`/signals?signal=${s.id}`} aria-label={`Go to signal: ${s.name}`} onClick={(e) => open(e, s)}>Go to signal ↑</a>
                  <button type="button" id={`off-${s.id}`} className="ln mu" aria-label={`Remove: ${s.name}`} onClick={() => saving.remove(s.id, "list")}>Remove</button></p></>}
                {failed?.id === s.id && failed.spot === "list" && <Failed />}</li>
            ))}</ul></div>
        );
      })}
    </div></section>
  );
}
