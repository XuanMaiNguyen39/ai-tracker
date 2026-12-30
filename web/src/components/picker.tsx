"use client";
// Opens one calendar item in place. The server sends every item's details; this only chooses which one shows.
import { createContext, useContext, useState, type ReactNode } from "react";

const Chosen = createContext<{ id: string; choose: (id: string) => void }>({ id: "", choose: () => {} });

export function Picker({ first, children }: { first: string; children: ReactNode }) {
  const [id, setId] = useState(first);
  const choose = (next: string) => {
    setId(next);
    const address = new URL(window.location.href);
    address.searchParams.set("item", next);
    window.history.replaceState(null, "", address);
  };
  return <Chosen value={{ id, choose }}>{children}</Chosen>;
}

export function Pick({ id, className, children }: { id: string; className: string; children: ReactNode }) {
  const chosen = useContext(Chosen);
  return <button type="button" className={className} aria-pressed={chosen.id === id} onClick={() => chosen.choose(id)}>{children}</button>;
}

export function Picked({ id, children }: { id: string; children: ReactNode }) {
  return <div className="dg" hidden={useContext(Chosen).id !== id}>{children}</div>;
}
