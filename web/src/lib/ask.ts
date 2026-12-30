// Reads the address of a page. Anything unexpected is ignored, never passed on.
import { TOPICS, READERS } from "./records.ts";
import type { Reader, Topic } from "./words.ts";

export type Asked = Promise<Record<string, string | string[] | undefined>>;

export async function ask(asked: Asked) {
  const params = await asked;
  const one = (name: string) => (typeof params[name] === "string" && params[name] ? params[name].slice(0, 200) : undefined);
  const among = <T extends string>(name: string, allowed: readonly T[]) => allowed.find((value) => value === one(name));
  return { issue: one("issue"), item: one("item"), q: one("q") ?? "", reader: among<Reader>("reader", READERS), topic: among<Topic>("topic", TOPICS), label: among("label", ["Gold", "Promising", "Watch", "Unproven", "none"] as const) };
}
