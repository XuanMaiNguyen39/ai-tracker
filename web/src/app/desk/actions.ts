"use server";
// Every change the owner can make. Each one checks who is asking, then calls one function in the database, which checks the rule itself.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as desk from "../../lib/desk.ts";
import { requireOwner } from "../../lib/require-owner.ts";

const said = (form: FormData, name: string, most = 200) => {
  const value = form.get(name);
  return typeof value === "string" ? value.trim().slice(0, most) : "";
};
const number = (form: FormData, name: string) => { const n = Number(said(form, name, 15)); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
const day = (form: FormData, name: string) => { const d = said(form, name, 10); return /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d)) ? d : null; };

// The database explains a refusal in plain words. The page shows its own words for it, chosen by name, never text from the address.
const REFUSALS: [RegExp, string][] = [
  [/Give a reason/, "reason"], [/lower label/, "label"], [/has not finished yet/, "running"], [/already finished/, "closed"], [/already decided/, "decided"], [/Start the month first/, "start"], [/every part/, "parts"], [/in the future/, "future"],
  [/already in use/, "used"], [/do not allow a machine/, "barred"], [/have to be checked/, "unchecked"], [/look like a link/, "link"], [/here already/, "twice"], [/Twelve themes/, "twelve"], [/all three/, "three"], [/not begun/, "early"],
];
async function attempt(work: () => Promise<unknown>): Promise<string | null> {
  try {
    await work();
    return null;
  } catch (error) {
    const { code, message = "" } = error as { code?: string; message?: string };
    const known = code === "23514" ? REFUSALS.find(([words]) => words.test(message))?.[1] : code === "P0002" ? "gone" : undefined;
    if (!known) console.error("The desk could not save a change:", code ?? "no code");
    return known ?? "failed";
  }
}
/** Runs one change, then shows the same part of the desk again with a short message. */
async function then(work: () => Promise<unknown>, done: string, where: string, elsewhere = where): Promise<never> {
  const problem = await attempt(work);
  revalidatePath("/", "layout");
  redirect(`${problem ? elsewhere : where}${where.includes("?") ? "&" : "?"}${problem ? `problem=${problem}` : `done=${done}`}#message`);
}

export async function startMonth() {
  await requireOwner();
  await then(desk.start, "started", "/desk?step=start");
}

const noteFrom = (form: FormData, how: string): desk.Note => ({
  source: said(form, "source", 60), how, title: said(form, "title") || null, published: day(form, "published"), found: said(form, "found", 4000) || null, know: said(form, "know", 1000) || null, why: said(form, "why", 1000) || null, quote: said(form, "quote", 4000) || null,
});
export async function saveNote(form: FormData) {
  await requireOwner();
  const how = said(form, "how", 20), here = said(form, "source", 60), next = said(form, "next", 60);
  const to = (id: string) => `/desk?step=read&source=${encodeURIComponent(id)}`;
  // A note that is not complete yet is kept as a draft, so no typing is lost.
  const problem = await attempt(() => desk.saveNote(noteFrom(form, how)));
  if (problem === "parts") await attempt(() => desk.saveNote(noteFrom(form, "draft")));
  revalidatePath("/desk");
  redirect(`${to(problem || !next ? here : next)}&${problem ? `problem=${problem}` : `done=${how === "note" ? "note" : how === "skipped" ? "skipped" : "nothing"}`}#message`);
}
/** Keeps what has been typed while the owner is still writing. Says whether it worked, and changes nothing on the page. */
export async function keepDraft(form: FormData): Promise<boolean> {
  await requireOwner();
  return (await attempt(() => desk.saveNote(noteFrom(form, "draft")))) === null;
}

const REVIEW = "/desk?step=review&tab=";
export async function judge(form: FormData) {
  await requireOwner();
  const decision = said(form, "decision", 20);
  await then(() => desk.judge(said(form, "id", 20), decision, said(form, "reason", 500) || null, said(form, "to", 20) || null), ["accepted", "lowered", "rejected"].includes(decision) ? decision : "saved", `${REVIEW}signals`);
}
export async function takeOut(form: FormData) {
  await requireOwner();
  await then(() => desk.takeOut(number(form, "id"), said(form, "reason", 500)), "out", `${REVIEW}chances`);
}
export async function putBack(form: FormData) {
  await requireOwner();
  await then(() => desk.putBack(number(form, "id")), "back", `${REVIEW}chances`);
}
export async function decideTheme(form: FormData) {
  await requireOwner();
  const yes = said(form, "yes", 3) === "yes";
  await then(() => desk.decideTheme(number(form, "id"), yes), yes ? "theme" : "kept", `${REVIEW}themes`);
}
export async function decideFind(form: FormData) {
  await requireOwner();
  await then(() => desk.decideFind(number(form, "id"), said(form, "choice", 20)), "find", `${REVIEW}finds`);
}
export async function pauseAdding(form: FormData) {
  await requireOwner();
  const paused = said(form, "paused", 3) === "yes";
  await then(() => desk.pauseAdding(paused), paused ? "paused" : "resumed", `${REVIEW}finds`);
}
export async function stopPublisher(form: FormData) {
  await requireOwner();
  await then(() => desk.markSource(said(form, "id", 60), said(form, "what", 6) === "resume" ? "resume" : "stop"), said(form, "what", 6) === "resume" ? "resumedSource" : "stopped", `${REVIEW}finds`);
}
export async function carry(form: FormData) {
  await requireOwner();
  const yes = said(form, "yes", 3) === "yes";
  await then(() => desk.carry(number(form, "id"), yes), yes ? "carried" : "uncarried", "/desk?step=finish");
}
export async function addLink(form: FormData) {
  await requireOwner();
  await then(() => desk.addLink(said(form, "link", 2001), said(form, "note", 500)), "link", "/desk?step=review&tab=finds", "/desk?step=start&link=open");
}
export async function finishMonth(form: FormData) {
  await requireOwner();
  if (form.get("sure") !== "yes") redirect("/desk?step=finish&problem=sure#message");
  await then(() => desk.finish(said(form, "month", 10)), "closed", "/desk?step=start", "/desk?step=finish");
}

// The Sources page
const sources = (form: FormData) => `/desk/sources?how=${["automatic", "start", "you", "off"].includes(said(form, "how", 10)) ? said(form, "how", 10) : "automatic"}&open=${encodeURIComponent(said(form, "id", 60))}`;
export async function markSource(form: FormData) {
  await requireOwner();
  const what = said(form, "what", 20);
  const known = ["stop", "resume", "terms_same", "terms_changed", "withdraw"].includes(what);
  await then(() => desk.markSource(said(form, "id", 60), what), known ? what : "saved", what === "withdraw" ? `/desk/sources?how=you&open=${encodeURIComponent(said(form, "id", 60))}` : sources(form), sources(form));
}
export async function clearSource(form: FormData) {
  await requireOwner();
  await then(() => desk.clearSource(said(form, "id", 60), said(form, "who"), day(form, "on"), said(form, "covers", 500)), "cleared", `/desk/sources?how=start&open=${encodeURIComponent(said(form, "id", 60))}`, sources(form));
}
