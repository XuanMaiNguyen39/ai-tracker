"use client";
import { useState, type ReactNode } from "react";

/** The two answers about the terms appear once the terms have been opened, so nobody says "still the same" without looking. */
export function Terms({ href, name, page, children }: { href: string; name: string; page: boolean; children: ReactNode }) {
  const [opened, setOpened] = useState(false);
  return (
    <>
      <a className="soft" href={href} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)} onAuxClick={() => setOpened(true)}>Open the {page ? "page" : "terms"}<span className="sr"> of {name}, in a new tab</span><span aria-hidden="true">↗</span></a>
      {opened ? children : <><noscript>{children}</noscript><p className="quiet first">Open this first. Then you can say if the terms have changed.</p></>}
    </>
  );
}
