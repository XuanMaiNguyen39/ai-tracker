// The real agent platform: Claude Managed Agents. The sign-in comes from `ant auth login`, never from this code.
import Anthropic from "@anthropic-ai/sdk";
import { existsSync, readFileSync } from "node:fs";
import type { Event, Platform } from "./session.ts";
import type { Agent } from "./submissions.ts";

const lock = new URL("../../claude-lock.json", import.meta.url);

/** Pins each agent to the version it has now, so one run never mixes two versions. */
export async function claude(): Promise<Platform & { versions: Record<string, string> }> {
  if (!existsSync(lock)) throw new Error("The agents do not exist yet");
  const made = JSON.parse(readFileSync(lock, "utf8")).resources as Record<string, { id: string }>;
  const idOf = (path: string) => {
    const id = made[`./generated/${path}`]?.id;
    if (!id) throw new Error(`${path} has not been created yet`);
    return id;
  };
  const { beta } = new Anthropic({ maxRetries: 8 });
  const pinned = new Map<Agent, Promise<number>>();
  const versions: Record<string, string> = {};
  const versionOf = (agent: Agent) => {
    if (!pinned.has(agent)) pinned.set(agent, beta.agents.retrieve(idOf(`agents/${agent}.md`)).then((a) => (versions[agent] = String(a.version), a.version)));
    return pinned.get(agent)!;
  };
  return {
    versions,
    async start(job, limitCents) {
      const version = await versionOf(job.agent);
      const session = await beta.sessions.create({
        agent: { type: "agent", id: idOf(`agents/${job.agent}.md`), version },
        environment_id: idOf(`environments/${job.agent === "scout" ? "search" : "closed"}.yaml`),
        title: job.title,
        budget: { type: "limit", max_list_cost: { amount: String(limitCents), currency: "USD" } },
        initial_events: [{ type: "user.message", content: [{ type: "text", text: job.message }] }],
      });
      return { id: session.id, version: String(version) };
    },
    async events(session) {
      const list: Event[] = [];
      for await (const event of beta.sessions.events.list(session, { order: "asc" })) list.push(event as unknown as Event);
      return list;
    },
    async answer(session, call, text, isError) {
      await beta.sessions.events.send(session, { events: [{ type: "user.custom_tool_result", custom_tool_use_id: call, content: [{ type: "text", text }], is_error: isError }] });
    },
    async stop(session) {
      await beta.sessions.events.send(session, { events: [{ type: "user.interrupt" }] });
    },
    async cost(session) {
      const { usage } = await beta.sessions.retrieve(session);
      if (!usage?.list_cost) throw new Error(`Session ${session} did not say what it cost`);
      return { cents: Number(usage.list_cost.amount), searches: usage.server_tool_use?.web_search_requests ?? 0 };
    },
  };
}
