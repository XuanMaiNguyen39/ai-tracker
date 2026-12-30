// Runs one task with one agent: starts a session with a hard spending limit, checks what it sends, and records the cost.
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import type { Job } from "./jobs.ts";
import type { Agent } from "./submissions.ts";

export type Settings = Record<Agent, { model: string; limit_cents: number; test_cents: number }>;
export const settings = (): Settings => JSON.parse(readFileSync(new URL("../../generated/agents.json", import.meta.url), "utf8"));

/** The parts of a session event this code looks at. */
export type Event = {
  id: string; type: string; name?: string; input?: unknown; evaluated_permission?: string; custom_tool_use_id?: string;
  stop_reason?: { type: string; event_ids?: string[] }; error?: { message?: string };
};
/** What the agent platform does for us. Tests use a pretend one, which costs nothing. */
export type Platform = {
  start(job: Job, limitCents: number): Promise<{ id: string; version: string }>;
  events(session: string): Promise<Event[]>;
  answer(session: string, call: string, text: string, isError: boolean): Promise<void>;
  stop(session: string): Promise<void>;
  cost(session: string): Promise<{ cents: number; searches: number }>;
};

export type Outcome<T> = {
  session: string; agent: Agent; version: string; cents: number; searches: number;
  /** done: accepted. dropped: still wrong after one correction. silent: ended without an answer. limit: out of money, time or searches. */
  state: "done" | "dropped" | "silent" | "limit" | "failed";
  value: T | null; errors: string[];
};
export type Run = { limitCents: number; wait?: (ms: number) => Promise<unknown>; everyMs?: number; longestMs?: number };

export async function run<T>(platform: Platform, job: Job<T>, { limitCents, wait = sleep, everyMs = 3_000, longestMs = 15 * 60_000 }: Run): Promise<Outcome<T>> {
  const { id, version } = await platform.start(job, limitCents);
  const answered = new Set<string>();
  let tries = 0, value: T | null = null, errors: string[] = [], state = "silent" as Outcome<T>["state"], stopping = false;

  const reply = async (call: string, text: string, isError: boolean) => {
    await platform.answer(id, call, text, isError);
    answered.add(call);
  };
  const handle = async (event: Event) => {
    if (state === "done") return reply(event.id, "Already accepted. Finish now.", false);
    if (tries >= 2) return reply(event.id, "No more corrections. Finish now.", true);
    if (event.name !== job.tool) return tries++, reply(event.id, `This task needs ${job.tool}.`, true);
    tries++;
    const checked = job.read(event.input);
    errors = checked.errors;
    if (!errors.length || (tries === 2 && checked.value !== null)) {
      value = checked.value; // on the second try, the good records are kept and the bad ones dropped
      state = "done";
      return reply(event.id, "Accepted. Finish now.", false);
    }
    state = "dropped";
    return reply(event.id, tries === 1 ? `Not accepted. Correct these and send the whole record once more:\n- ${errors.join("\n- ")}` : "Not accepted. Finish now.", true);
  };

  for (let waited = 0; ; waited += everyMs) {
    const events = await platform.events(id);
    for (const event of events) if (event.type === "user.custom_tool_result" && event.custom_tool_use_id) answered.add(event.custom_tool_use_id);
    const last = events.findLast((e) => e.type === "session.status_idle" || e.type === "session.status_running" || e.type === "session.status_terminated");
    const waitingFor = last?.stop_reason?.type === "requires_action" ? (last.stop_reason.event_ids ?? []) : [];
    const searches = events.filter((e) => e.type === "agent.tool_use" && e.name === "web_search").length;
    // Without a stated permission, a call is ours to answer only once the session says it is waiting for it.
    const calls = events.filter((e) => e.type === "agent.custom_tool_use" && !answered.has(e.id) && (e.evaluated_permission === "allow" || (!e.evaluated_permission && waitingFor.includes(e.id))));
    for (const call of calls) await handle(call);
    if (!calls.length && last?.type === "session.status_terminated") {
      if (state !== "done") { state = "failed"; errors = [events.findLast((e) => e.error)?.error?.message ?? "The session ended early"]; }
      break;
    }
    if (!calls.length && last?.type === "session.status_idle" && last.stop_reason?.type !== "requires_action") {
      const why = last.stop_reason?.type;
      if (state !== "done" && (why === "budget_reached" || stopping)) { state = "limit"; errors = [stopping ? "Stopped by the pipeline" : "The session reached its spending limit"]; }
      else if (state !== "done" && why === "retries_exhausted") { state = "failed"; errors = ["The agent platform gave up"]; }
      break;
    }
    if (!stopping && (waited >= longestMs || (job.searches && searches > job.searches))) { stopping = true; await platform.stop(id); }
    else if (stopping && waited >= longestMs + 120_000) { if (state !== "done") { state = "limit"; errors = ["It did not stop in time"]; } break; }
    await wait(everyMs);
  }
  return { session: id, agent: job.agent, version, ...(await platform.cost(id)), state, value, errors };
}

/** Holds back new work once money already spent, plus the most that running work could cost, would pass the limit. */
export class Purse {
  spent = 0;
  #held = 0;
  readonly limitCents: number;
  constructor(limitCents: number) { this.limitCents = limitCents; }
  /** "leave" is kept back for later steps, so early ones cannot use up the money for the last. */
  async use<T>(cents: number, work: () => Promise<Outcome<T>>, leave = 0): Promise<Outcome<T> | null> {
    if (this.spent + this.#held + cents > this.limitCents - leave) return null;
    this.#held += cents;
    let cost = cents; // if it breaks before saying what it cost, count all of it
    try {
      const result = await work();
      cost = result.cents;
      return result;
    } finally {
      this.#held -= cents;
      this.spent += cost;
    }
  }
}

/** Does the jobs side by side, a few at a time. */
export async function sideBySide<A, B>(list: A[], atOnce: number, work: (one: A) => Promise<B>): Promise<B[]> {
  const results: B[] = new Array(list.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(atOnce, list.length) }, async () => {
    while (next < list.length) { const i = next++; results[i] = await work(list[i]!); }
  }));
  return results;
}
