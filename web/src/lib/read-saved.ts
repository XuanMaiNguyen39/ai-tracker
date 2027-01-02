// The saved signals, for the owner only: call requireOwner() first.
import { atDesk } from "./database.ts";
import type { Category, Saved } from "./saved.ts";

export const getSaved = (): Promise<Saved> =>
  atDesk(async (query) => Object.fromEntries((await query<{ id: string; category: Category }>("select id, category from desk.saved_signals")).map((r) => [r.id, r.category])));
