// The only place in the collector that touches the internet. Every request, and every redirect, passes the policy gate first.
import type { Answer } from "./policy.ts";

export class Refused extends Error {}
export type Options = {
  gate: (address: string) => Promise<Answer>;
  /** Milliseconds between two requests to one source. */
  pause: number;
  /** Sent only to a source that asks for one. */
  contact?: string;
  net?: typeof fetch;
  wait?: (ms: number) => Promise<unknown>;
};

const TRIES = 3;
const MOST_BYTES = 30_000_000;

export function reader({ gate, pause, contact, net = fetch, wait = (ms) => new Promise((done) => setTimeout(done, ms)) }: Options) {
  let next = 0;

  async function once(address: string): Promise<string> {
    let url = address;
    for (let hop = 0; hop < 4; hop++) {
      const answer = await gate(url);
      if (!answer.ok) throw new Refused(hop ? `Sent on to another address: ${answer.why}` : answer.why);
      await wait(Math.max(0, next - Date.now()));
      next = Date.now() + pause;
      const reply = await net(url, { redirect: "manual", signal: AbortSignal.timeout(60_000), headers: { "user-agent": `ai-tracker/1.0${contact ? ` ${contact}` : ""}`, accept: "*/*" } });
      if (reply.status >= 300 && reply.status < 400) {
        await reply.body?.cancel();
        const to = reply.headers.get("location");
        if (!to || !URL.canParse(to, url)) throw new Error("It redirected to nowhere");
        url = new URL(to, url).href;
        continue;
      }
      if (!reply.ok) {
        await reply.body?.cancel();
        throw Object.assign(new Error(`It answered with error ${reply.status}`), { final: reply.status < 500 && reply.status !== 429 && reply.status !== 408 });
      }
      const parts: Uint8Array[] = [];
      let size = 0;
      for await (const part of reply.body ?? []) {
        if ((size += part.length) > MOST_BYTES) throw Object.assign(new Error("It is too large"), { final: true });
        parts.push(part);
      }
      return new TextDecoder().decode(Buffer.concat(parts));
    }
    throw Object.assign(new Error("It redirected too many times"), { final: true });
  }

  /** Three tries, waiting longer each time. A refusal is never tried again. */
  return async function get(address: string): Promise<string> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await once(address);
      } catch (error) {
        if (error instanceof Refused || (error as { final?: boolean }).final || attempt === TRIES) throw error;
        await wait(2_000 * 4 ** (attempt - 1));
      }
    }
  };
}
