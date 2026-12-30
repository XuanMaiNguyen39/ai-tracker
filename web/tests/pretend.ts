import type { Job } from "../agents/jobs.ts";
import type { Event, Platform } from "../agents/session.ts";

/** A pretend platform. The brain sees the task and says what to send on each try; null means it stops without answering. */
export type Brain = (job: Job, attempt: number, reply: string) => unknown;
export function pretend(brain: Brain, { cents = 2, ending = "end_turn", tool, permission = "allow", searches = 0 }: { cents?: number; ending?: string; tool?: string; permission?: string | null; searches?: number } = {}): Platform & { started: { job: Job; limit: number }[]; replies: string[]; stopped: string[] } {
  const sessions = new Map<string, { job: Job; events: Event[]; attempt: number }>();
  const started: { job: Job; limit: number }[] = [], replies: string[] = [], stopped: string[] = [];
  let count = 0;
  const step = (id: string, reply: string) => {
    const s = sessions.get(id)!;
    const input = brain(s.job, ++s.attempt, reply);
    if (input === null || /Finish now/.test(reply)) return void s.events.push({ id: `idle${++count}`, type: "session.status_idle", stop_reason: { type: ending } });
    const call = `call${++count}`;
    s.events.push({ id: call, type: "agent.custom_tool_use", name: tool ?? s.job.tool, input, evaluated_permission: permission ?? undefined }, { id: `idle${++count}`, type: "session.status_idle", stop_reason: { type: "requires_action", event_ids: [call] } });
  };
  return {
    started, replies, stopped,
    async start(job, limit) {
      const id = `s${++count}`;
      started.push({ job, limit });
      sessions.set(id, { job, attempt: 0, events: Array.from({ length: searches }, (_, i) => ({ id: `w${id}${i}`, type: "agent.tool_use", name: "web_search" })) });
      if (searches) sessions.get(id)!.events.push({ id: `r${id}`, type: "session.status_running" }); else step(id, "");
      return { id, version: "7" };
    },
    events: async (id) => [...sessions.get(id)!.events],
    async answer(id, call, text) {
      replies.push(text);
      sessions.get(id)!.events.push({ id: `a${++count}`, type: "user.custom_tool_result", custom_tool_use_id: call }, { id: `g${++count}`, type: "session.status_running" });
      step(id, text);
    },
    async stop(id) { stopped.push(id); sessions.get(id)!.events.push({ id: `i${++count}`, type: "session.status_idle", stop_reason: { type: "end_turn" } }); },
    cost: async () => ({ cents, searches }),
  };
}
