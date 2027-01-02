// Signals the owner saved to think about, and what the categories mean. app/signals/actions.ts keeps them, lib/read-saved.ts reads them.
/** "star" is a signal saved without saying why. */
export type Category = "star" | "idea" | "proof" | "no";
/** Each saved signal and its category. */
export type Saved = Record<string, Category>;

export const SAVED_AS: Record<Category, { name: string; means: string }> = {
  idea: { name: "Big idea", means: "Could become something to build or sell" },
  proof: { name: "Supporting evidence", means: "Backs up a point you want to make" },
  star: { name: "Interesting", means: "Saved to read again" },
  no: { name: "Not for me", means: "Kept apart, so you remember you ruled it out" },
};
/** The order of the groups in the saved list. */
export const CATEGORIES = Object.keys(SAVED_AS) as Category[];
/** The categories a person can choose after saving. Choosing the same one again goes back to "star". */
export const REASONS: Category[] = ["idea", "proof", "no"];

/** The list after one change. No category takes the signal off. */
export function withChange(saved: Saved, id: string, category: Category | null): Saved {
  const { [id]: _, ...rest } = saved;
  return category ? { ...rest, [id]: category } : rest;
}
