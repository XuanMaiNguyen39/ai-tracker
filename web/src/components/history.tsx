import type { Label } from "../lib/scoring.ts";
import { displayPoints } from "../lib/scoring.ts";
import { monthYear, shortMonth } from "../lib/words.ts";
import { Label as LabelMark } from "./marks.tsx";
import { Cell, Head, Row, Table } from "./table.tsx";

type Past = { month: string; points: number; label: Label; version: string };

/** A line once three months exist; before that, a sentence. The table below the line holds the same numbers. */
export function History({ past }: { past: Past[] }) {
  const last = past.at(-1);
  if (!last) return null;
  if (past.length < 3) return <p className="src">Score history: {past.map((h) => `${displayPoints(h.points)} in ${monthYear(h.month)}`).join(", ")}, scoring version {last.version.replace("v", "")}. A history line appears after three months.</p>;
  const [width, height, left, right, bottom, top] = [720, 200, 36, 24, 28, 10];
  const x = (n: number) => left + (n * (width - left - right)) / (past.length - 1);
  const y = (points: number) => top + (1 - points / 100) * (height - top - bottom);
  return (
    <section className="sec">
      <h2>Score history</h2>
      <p className="m" style={{ marginTop: 6 }}>{displayPoints(past[0]!.points)} in {monthYear(past[0]!.month)}, {displayPoints(last.points)} in {monthYear(last.month)}.</p>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", maxWidth: width, marginTop: 16, font: "13px var(--sans)" }} aria-hidden="true">
        {[0, 45, 70, 100].map((v) => <g key={v}><line x1={left} x2={width - right} y1={y(v)} y2={y(v)} stroke={v === 70 ? "var(--bronze)" : "var(--hair)"} /><text x={left - 8} y={y(v) + 4} textAnchor="end" fill="var(--grey)">{v}</text></g>)}
        <polyline points={past.map((h, n) => `${x(n)},${y(h.points)}`).join(" ")} fill="none" stroke="var(--navy)" strokeWidth="2" />
        {past.map((h, n) => <g key={h.month}><circle cx={x(n)} cy={y(h.points)} r="4" fill="var(--navy)" /><text x={x(n)} y={height - 6} textAnchor="middle" fill="var(--grey)">{shortMonth(h.month)}</text></g>)}
      </svg>
      <p className="src">Points out of 100 in each issue. Gold needs 70. Source: this tracker’s published scores.</p>
      <details><summary className="link">Show as a table</summary>
        <Table label="Score history" head={[["Issue"], ["Points"], ["Label"], ["Scoring version"]]}>
          {past.map((h) => <Row key={h.month}><Head>{monthYear(h.month)}</Head><Cell name="Points">{h.points}</Cell><Cell name="Label"><LabelMark label={h.label} /></Cell><Cell name="Scoring version">{h.version}</Cell></Row>)}
        </Table>
      </details>
    </section>
  );
}
