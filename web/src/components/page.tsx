// The frame every reader page shares: the menu, the Issue menu and any notice about the issue shown.
import Link from "next/link";
import type { ReactNode } from "react";
import type { Issue } from "../lib/read.ts";
import { fullDate, monthYear } from "../lib/words.ts";
import { IssueMenu } from "./issue-menu.tsx";

/** Keeps the chosen issue in an address. */
export const at = (path: string, issue: Issue | null, more: Record<string, string | undefined> = {}) => {
  const query = new URLSearchParams(Object.entries({ issue: issue?.chosen, ...more }).filter((e): e is [string, string] => Boolean(e[1])));
  return query.size ? `${path}?${query}` : path;
};

const PAGES = [["/", "Dashboard"], ["/map", "Evidence map"], ["/ideas", "Ideas"], ["/skills", "Skills"]] as const;

export function Page({ path, issue, children, className = "main", full }: { path: string; issue: Issue | null; children: ReactNode; className?: string; full?: boolean }) {
  return (
    <div className={full ? "full" : undefined}>
      <a className="skip" href="#content">Skip to the content</a>
      <header className="w">
        <div className="mast">
          <span className="sf">AI Tracker</span>
          <nav className="nav" aria-label="Main">
            {PAGES.map(([to, name]) => <Link key={to} href={at(to, issue)} prefetch={false} aria-current={path === to ? "page" : undefined}>{name}</Link>)}
          </nav>
          <div className="side">
            {issue && <IssueMenu chosen={issue.chosen ?? ""} options={[
              ...issue.months.map((m, i) => ({ value: i ? m.month.slice(0, 7) : "", name: monthYear(m.month) })),
              { value: "all", name: "All time" },
            ]} />}
            <Link className="link" href={at("/search", issue)} prefetch={false}>Search</Link>
            <Link className="link" href="/desk" prefetch={false}>Owner’s desk</Link>
          </div>
        </div>
      </header>
      <main id="content" tabIndex={-1} className={`w ${className}`}>
        {issue && <Notices issue={issue} path={path} />}
        {children}
      </main>
    </div>
  );
}

function Notices({ issue, path }: { issue: Issue; path: string }) {
  const { problem } = issue;
  return (
    <>
      {issue.frozen_at && (
        <div className="note" style={{ marginTop: 0, marginBottom: 28 }}>
          <p><strong>{monthYear(issue.month)}.</strong> As published on {fullDate(issue.frozen_at)}. {!issue.current && <Link href={path} prefetch={false}>Go to the current month</Link>}</p>
          {issue.corrections.map((c, i) => <p key={i} className="s" style={{ marginTop: 6 }}>Corrected on {fullDate(c.made_on)}: “{c.original}” should read “{c.replacement}” {c.reason}.</p>)}
        </div>
      )}
      {problem && !issue.frozen_at && (
        <p className="note" style={{ marginTop: 0, marginBottom: 28 }}>
          {problem.last ? `Last updated ${fullDate(problem.last)}. ` : ""}The {monthYear(problem.month)} run {problem.state === "failed" ? "failed" : "stopped"}{problem.why ? ` at this step: ${problem.why}` : ""}. Everything already published is still here.
        </p>
      )}
    </>
  );
}
