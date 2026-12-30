import Link from "next/link";
import type { Issue, Item, Report } from "../lib/read.ts";
import { displayPoints } from "../lib/scoring.ts";
import { Outside } from "./marks.tsx";
import { at } from "./page.tsx";

/** What an idea or a skill rests on: items by score, reports by publisher. */
export const RestsOn = ({ ids, items, reports, issue }: { ids: string[] | null; items: Item[]; reports: Report[]; issue: Issue }) =>
  (ids ?? []).map((id) => {
    const item = items.find((i) => i.id === id);
    const report = reports.find((r) => r.id === id);
    if (item) return <Link key={id} className="basis" href={at(`/items/${id}`, issue)} prefetch={false}>{item.short_name}{item.points == null ? "" : `, ${displayPoints(item.points)}`}</Link>;
    if (report) return report.url ? <Outside key={id} href={report.url} className="basis">{report.firm}</Outside> : <span key={id} className="basis">{report.firm}</span>;
    return null;
  });
