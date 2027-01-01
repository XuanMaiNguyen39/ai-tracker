"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";

/** The two answers about the terms appear once the terms have been opened, so nobody says "still the same" without looking. */
export function Terms({ href, name, page, children }: { href: string; name: string; page: boolean; children: ReactNode }) {
  const [opened, setOpened] = useState(false);
  return (
    <>
      <a className={opened ? "ob opened" : "ob"} href={href} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)} onAuxClick={() => setOpened(true)}>Open the {page ? "page" : "terms"}&nbsp;<span aria-hidden="true">↗</span><span className="read"> of {name}, in a new tab</span></a>
      {opened ? children : <noscript>{children}</noscript>}
    </>
  );
}

/** The list narrows while the owner types. Without browser code, Enter does the same. */
export function Find({ q, how }: { q: string; how: string }) {
  const router = useRouter(), pause = useRef<ReturnType<typeof setTimeout>>(undefined);
  const look = (text: string) => { clearTimeout(pause.current); pause.current = setTimeout(() => router.replace(text.trim() ? `/desk/sources?how=${how}&q=${encodeURIComponent(text.trim())}` : `/desk/sources?how=${how}`, { scroll: false }), 200); };
  return <form action="/desk/sources" method="get" role="search"><input type="hidden" name="how" value={how} /><label>Find a source<input key={q ? "on" : "off"} autoFocus={Boolean(q)} type="search" name="q" defaultValue={q} placeholder="Such as Eurostat" maxLength={60} onChange={(e) => look(e.target.value)} /></label></form>;
}
