import type { Item } from "./read.ts";
import { addMonths } from "./words.ts";

export type Column = { month: string | null; short: string; full: string; highlighted: Item[]; others: Item[] };

/** One column for each of the last months, oldest first, after one column for everything older. */
export function calendar(items: Item[], last: string, months: number, highlights: number, name: { short: (day: string) => string; full: (day: string) => string }): Column[] {
  const first = addMonths(last, 1 - months);
  const split = (list: Item[]) => {
    const best = list.filter((i) => i.on_map).sort((a, b) => (b.points ?? 0) - (a.points ?? 0)).slice(0, highlights);
    return { highlighted: list.filter((i) => best.includes(i)), others: list.filter((i) => !best.includes(i)) };
  };
  const older = items.filter((i) => i.month < first);
  const years = new Set(older.map((i) => i.month.slice(0, 4)));
  const olderName = years.size === 1 && first.endsWith("-01-01") ? [...years][0]! : "Earlier";
  const columns = Array.from({ length: months }, (_, n) => addMonths(first, n)).map((month) => ({ month, short: name.short(month), full: name.full(month), ...split(items.filter((i) => i.month === month)) }));
  return older.length ? [{ month: null, short: olderName, full: olderName, ...split(older) }, ...columns] : columns;
}

/** Empty months are narrow, so the ones with something in them get the room. */
export const widths = (columns: Column[]) =>
  columns.map((c) => (c.highlighted.length ? (c.others.length ? "minmax(0, 1.55fr)" : "minmax(0, 1.35fr)") : c.others.length ? "minmax(0, 0.95fr)" : "30px")).join(" ");
