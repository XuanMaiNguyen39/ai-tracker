// Labels, marks, figures and levels. Every page shows them through these, so they always look and read the same.
import type { Evidence, Item } from "../lib/read.ts";
import { displayPoints, type Label as LabelName } from "../lib/scoring.ts";
import { fullDate, monthYear, parts, type Figures } from "../lib/words.ts";
import { LOGOS } from "./logos.ts";

/** A label is always a dot and its word, never colour alone. */
export const Label = ({ label, points }: { label: LabelName | null; points?: number | null }) => (
  <span className={`lb ${label ?? "m"}`}>{label ? `${label}${points == null ? "" : `, ${displayPoints(points)}`}` : "Not scored yet"}</span>
);

export const Caution = () => <span className="brick">Caution</span>;

/** Whether a score is a trial one, whether an alert is provisional, and whether the owner has reviewed it. */
export const Marks = ({ item }: { item: Item }) => (
  <>
    {item.caution && <Caution />}
    {item.trial_score && <i>Trial score</i>}
    {item.status === "provisional" && <i>Provisional, found {fullDate(item.first_seen)}</i>}
    {item.review_state === "not_yet_reviewed" && item.label && <i>Not yet reviewed</i>}
  </>
);

export const Outside = ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className={className}>{children}</a>
);

/** A stored text with its figures. Each figure opens its source. */
export const Words = ({ text, figures }: { text: string; figures: Figures }) =>
  parts(text, figures).map((part, i) =>
    typeof part === "string" ? part
    : part.url ? <Outside key={i} href={part.url} className="fig">{part.text}<span className="sr"> (source: {part.source})</span></Outside>
    : <span key={i}>{part.text}</span>,
  );

/** The filled area, not the width, shows the level, so 2 of 4 looks half full. */
export const Level = ({ level, size = 24 }: { level: number; size?: number }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 30 30">
    <circle cx="15" cy="15" r="14" fill="var(--pale)" />
    {level > 0 && <circle cx="15" cy="15" r={(14 * Math.sqrt(level / 4)).toFixed(2)} fill="var(--navy)" />}
  </svg>
);

export const Logo = ({ name }: { name: string }) => (
  <svg role="img" aria-label={name} width="14" height="14" viewBox="0 0 24 24">
    {Object.hasOwn(LOGOS, name) ? <path fill="var(--grey)" d={LOGOS[name]} />
      : <text x="12" y="20" textAnchor="middle" fontFamily="var(--serif), Georgia, serif" fontSize="25" fill="var(--grey)">{[...name][0]}</text>}
  </svg>
);

/** The page to open for an item that is not on the evidence map. */
export const SourceLink = ({ item }: { item: Item }) => {
  const source = item.sources.find((s) => s.url);
  if (!source?.url) return <span className="s m">Source: {item.sources.map((s) => s.publisher).join(", ")}</span>;
  return (
    <span className="st">
      {source.view === "press" && <i>From a press report</i>}
      <Outside href={source.url} className="link">Open the source</Outside>
    </span>
  );
};

const KINDS: Record<string, string> = { consultant: "Analyst or consulting firm", vendor: "Vendor", researcher: "Independent research", government: "Government", press: "Press report" };
export const EvidenceRow = ({ evidence: e, figures }: { evidence: Evidence; figures: Figures }) => (
  <div className="rule" style={{ paddingTop: 16 }}>
    <p className="m">{e.direction === "supports" ? "Supports" : "Contradicts"}</p>
    {e.figure && <p className="sf big">{figures[e.id]!.text}</p>}
    <p style={{ fontSize: 18 }}>{e.finding}</p>
    <p className="src">{e.publisher}, {monthYear(e.published)}. {KINDS[e.publisher_view]}.{e.sample ? ` ${e.sample}.` : ""} Checked {fullDate(e.checked)}.{e.credit_line ? ` ${e.credit_line}` : ""}</p>
    {e.url && <Outside href={e.url} className="link">Open the source</Outside>}
  </div>
);
