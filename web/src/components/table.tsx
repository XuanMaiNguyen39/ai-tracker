// A table that turns into stacked rows on a phone. The roles are written out because stacking would remove them.
import type { ReactNode } from "react";

export const Table = ({ label, head, children, className = "stk" }: { label: string; head?: [name: string, width?: string][]; children: ReactNode; className?: string }) => (
  <table role="table" aria-label={label} className={head ? className : `${className} bare`}>
    {head && <thead role="rowgroup"><tr role="row">{head.map(([name, width], i) => <th key={i} role="columnheader" scope="col" style={{ width }}>{name}</th>)}</tr></thead>}
    <tbody role="rowgroup">{children}</tbody>
  </table>
);
export const Row = ({ children }: { children: ReactNode }) => <tr role="row">{children}</tr>;
export const Head = ({ children, width }: { children: ReactNode; width?: string }) => <th role="rowheader" scope="row" style={{ width }}>{children}</th>;
/** "name" is the column's name, shown above the cell on a phone. */
export const Cell = ({ children, name, className, width }: { children: ReactNode; name?: string; className?: string; width?: string }) => <td role="cell" data-l={name} className={className} style={{ width }}>{children}</td>;
