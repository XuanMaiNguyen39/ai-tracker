"use client";
// The pop-up that explains a page. It is a real dialog, so the keyboard stays inside it and Escape closes it.
import { useEffect, useRef, type ReactNode } from "react";

export function Help({ title, open, close, children }: { title: string; open: boolean; close: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (open) box.current?.showModal(); else box.current?.close(); }, [open]);
  return (
    <dialog ref={box} className="dlg" aria-labelledby="hw" onClose={close}>
      <button type="button" className="scr" tabIndex={-1} aria-label="Close" onClick={close} />
      <div className="dbx">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 20, alignItems: "start" }}><h2 id="hw">{title}</h2><button type="button" className="skp" autoFocus onClick={close}>Close</button></div>
        <div className="dg">{children}</div>
      </div>
    </dialog>
  );
}
