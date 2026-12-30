"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { decide, finish } from "../../lib/desk.ts";
import { requireOwner } from "../../lib/require-owner.ts";

const said = (form: FormData, name: string, most: number) => {
  const value = form.get(name);
  return typeof value === "string" ? value.trim().slice(0, most) : "";
};

/** The page shows a message by its name, never by text from the address. */
async function then(work: () => Promise<unknown>, done: string) {
  let word = `done=${done}`;
  try {
    await work();
  } catch (error) {
    // The database explains a refusal in these two ways. Anything else is a fault, and is not shown.
    const { code, message = "" } = error as { code?: string; message?: string };
    word = `problem=${code === "23514" && /reason/.test(message) ? "reason" : code === "23514" && /lower label/.test(message) ? "label" : code === "23514" && /has not finished/.test(message) ? "running" : code === "23514" && /already finished/.test(message) ? "finished" : code === "P0002" ? "gone" : "failed"}`;
    if (word === "problem=failed") console.error("The desk could not save a decision:", code ?? "no code");
  }
  revalidatePath("/", "layout");
  redirect(`/desk?${word}#review`);
}

export async function review(form: FormData) {
  await requireOwner();
  const decision = said(form, "decision", 20);
  await then(() => decide({ kind: said(form, "kind", 20), id: said(form, "id", 20), decision, reason: said(form, "reason", 500) || null, label: said(form, "label", 20) || null }), decision === "accepted" || decision === "lowered" || decision === "rejected" ? decision : "saved");
}

export async function finishMonth(form: FormData) {
  await requireOwner();
  const month = said(form, "month", 10);
  if (form.get("sure") !== "yes") redirect("/desk?problem=sure#finish");
  await then(() => finish(month), "month");
}
