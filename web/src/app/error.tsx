"use client";
/** Shown when a page cannot read its records, such as before the online database is connected. */
export default function Problem() {
  return <main className="sheet"><h1>The records can’t be reached</h1><p>Nothing is lost. Try again in a minute. If it keeps happening, the database is not connected or is not answering.</p><button className="btn" onClick={() => window.location.reload()}>Try again</button></main>;
}
