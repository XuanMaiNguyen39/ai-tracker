"use server";
import { revalidatePath } from "next/cache";
import { atDesk } from "../../lib/database.ts";
import { requireOwner } from "../../lib/require-owner.ts";
import { CATEGORIES, type Category } from "../../lib/saved.ts";

/** Keeps one change to the saved list, or takes the signal off when the category is null. Says whether it worked. */
export async function keepSignal(id: string, category: Category | null): Promise<boolean> {
  await requireOwner();
  // What arrives here can be anything, whatever the types say
  if (typeof id !== "string" || id.length > 40 || (category !== null && !CATEGORIES.includes(category))) return false;
  try {
    await atDesk((query) => query("select desk.save_signal($1, $2)", [id, category]));
  } catch (error) {
    console.error("A saved signal could not be kept:", (error as { code?: string }).code ?? "no code");
    return false;
  }
  revalidatePath("/signals"); // so coming back to the page shows the list as it is now
  return true;
}
