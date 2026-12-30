// Turns feeds, web pages and data files into plain text. Nothing here runs or follows anything it finds.
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", hellip: "…", reg: "®", trade: "™" };

export const decode = (text: string) =>
  text.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (all, decimal, hex, name) => {
    if (name) return NAMED[name.toLowerCase()] ?? all;
    const code = decimal ? Number(decimal) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
  });

export const plain = (html: string) =>
  decode(html.replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1\s*>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<\/(p|div|li|h\d|tr|section|article)\s*>|<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, " "))
    .replace(/[^\S\n]+/g, " ").replace(/ ?\n[\s]*/g, "\n").trim();

export type Entry = { title: string; url: string; published: string | null; text: string };

const inside = (xml: string, tags: string[]) => {
  for (const tag of tags) {
    const found = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}\\s*>`, "i"))?.[1];
    if (found !== undefined) return found.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, raw) => raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"));
  }
  return "";
};

export function toDay(value: string): string | null {
  const time = Date.parse(value.trim());
  return Number.isNaN(time) ? null : new Date(time).toISOString().slice(0, 10);
}

/** Reads RSS and Atom. Anything without a title or a web link is left out. */
export function feedEntries(xml: string): Entry[] {
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(xml)) throw new Error("This is not a feed");
  return [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1\s*>/gi)].flatMap(([, , body = ""]) => {
    const links = [...body.matchAll(/<link\b([^>]*)>/gi)].map(([, attributes = ""]) => attributes);
    const alternate = links.find((a) => /rel=["']alternate["']/.test(a)) ?? links.find((a) => /href=/.test(a) && !/rel=/.test(a));
    const url = decode(alternate?.match(/href=["']([^"']+)["']/)?.[1] ?? decode(inside(body, ["link", "id"]))).trim();
    const title = plain(decode(inside(body, ["title"]))).replace(/\s+/g, " ");
    if (!title || !/^https?:\/\//.test(url)) return [];
    return [{ title, url, published: toDay(inside(body, ["pubDate", "published", "updated", "dc:date"])), text: plain(decode(inside(body, ["content:encoded", "content", "description", "summary"]))) }];
  });
}

/** Reads a comma-separated file, including quoted cells that hold commas, quotes and new lines. */
export function csvRows(text: string): Record<string, string>[] {
  const rows: string[][] = [[]];
  let cell = "", quoted = false;
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "," || c === "\n") {
      rows.at(-1)!.push(cell.replace(/\r$/, ""));
      cell = "";
      if (c === "\n") rows.push([]);
    } else cell += c;
  }
  if (cell || rows.at(-1)!.length) rows.at(-1)!.push(cell);
  const [head = [], ...body] = rows.filter((row) => row.some(Boolean));
  return body.map((row) => Object.fromEntries(head.map((name, i) => [name.trim(), row[i] ?? ""])));
}

const ABOUT_AI = /\b(AI|A\.I\.|artificial intelligence|machine learning|generative|LLMs?|language models?|foundation models?|GPT-?\w*|ChatGPT|Claude|Gemini|Copilot|Agentforce|Bedrock|SageMaker|Vertex|agentic|chatbots?|neural)\b/;
const ABOUT_AI_ANY_CASE = /artificial intelligence|machine learning|generative ai|language model|agentic/i;
export const isAboutAi = (text: string) => ABOUT_AI.test(text) || ABOUT_AI_ANY_CASE.test(text);

/** Keeps only the paragraphs about AI, word for word, because a company filing is far too long for an agent. */
export const aiParagraphs = (text: string, most = 60_000) => {
  let left = most;
  return text.split("\n").filter((p) => p.length > 60 && isAboutAi(p) && (left -= p.length + 1) >= 0).join("\n");
};

/** Does robots.txt let this program read the path? The longest matching rule wins, and a tie allows. */
export function robotsAllow(robots: string, path: string, agent = "ai-tracker"): boolean {
  const groups: { agents: string[]; rules: [boolean, string][] }[] = [];
  let naming = false;
  for (const line of robots.split("\n")) {
    const [, key = "", value = ""] = line.replace(/#.*/, "").match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/) ?? [];
    const name = key.toLowerCase();
    if (name === "user-agent") {
      if (!naming) groups.push({ agents: [], rules: [] });
      groups.at(-1)!.agents.push(value.toLowerCase());
    } else if ((name === "allow" || name === "disallow") && value) groups.at(-1)?.rules.push([name === "allow", value]);
    if (name) naming = name === "user-agent";
  }
  const ours = groups.filter((g) => g.agents.includes(agent));
  const matches = (rule: string) => new RegExp("^" + rule.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$")).test(path);
  const best = (ours.length ? ours : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules).filter(([, rule]) => matches(rule))
    .sort(([a, x], [b, y]) => y.length - x.length || Number(b) - Number(a))[0];
  return best?.[0] ?? true;
}
