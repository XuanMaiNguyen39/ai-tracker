"use client";
import { useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { keepDraft, saveNote } from "./actions.ts";

/** The note's form. What is typed is kept as a draft after a short pause. Without browser code the buttons still save everything. */
export function NoteForm({ children, saved }: { children: ReactNode; saved: boolean }) {
  const [state, setState] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined);
  const typed = useRef(0);
  const keep = async (at: number) => {
    if (!form.current) return;
    const kept = await keepDraft(new FormData(form.current)).catch(() => false);
    if (typed.current === at) setState(kept ? "Draft kept" : "This draft could not be kept. Press Save before you leave");
  };
  const change = () => {
    if (saved) return; // a finished note is never turned back into a draft by itself
    clearTimeout(pause.current);
    const at = ++typed.current;
    setState("Keeping your draft");
    pause.current = setTimeout(() => keep(at), 600);
  };
  return <form ref={form} action={saveNote} onSubmit={() => { clearTimeout(pause.current); typed.current++; setState(""); }} onChange={change}>{children}<p className="quiet" role="status">{state}</p></form>;
}

/** On a phone the list of sources is one box. Without browser code the button beside it does the same. */
export function PickSource({ now, options }: { now: string; options: { id: string; name: string; state: string }[] }) {
  const router = useRouter();
  return (
    <form className="pick" action="/desk" method="get">
      <input type="hidden" name="step" value="read" />
      <label className="field"><strong>Source</strong><select name="source" key={now} defaultValue={now} onChange={(e) => router.push(`/desk?step=read&source=${encodeURIComponent(e.target.value)}`, { scroll: false })}>{options.map((o) => <option key={o.id} value={o.id}>{o.name}{o.state && ` (${o.state.toLowerCase()})`}</option>)}</select></label>
      <noscript><button className="soft">Show it</button></noscript>
    </form>
  );
}
