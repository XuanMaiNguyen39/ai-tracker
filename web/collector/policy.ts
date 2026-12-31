// The policy gate: "may this address be read now?" It is asked again just before every single request.
// Everything that reads a source uses this one function. The answer is no unless every check says yes.

/** One row of tracker.source, with the fields the gate needs. */
export type Source = {
  id: string;
  name: string;
  publisher: string;
  lane: "open" | "ask_first" | "person_only" | null;
  clearance: "none" | "cleared" | "withdrawn";
  cleared_by: string | null;
  cleared_on: string | null;
  basis: string | null;
  terms_checked: string | null;
  switched_on: boolean;
  stopped_on: string | null;
  allowed_hosts: string[];
  storage_rule: "may_store_text" | "metadata_only" | "notes_only";
  route: string;
  feed_only: boolean;
  adapter: string | null;
  contact_required: boolean;
  found_by: "owner" | "scout";
  /** Set when the owner said on the Sources page that its terms have changed. */
  terms_changed_on?: string | null;
  /** Who at the company gave written permission, if the owner has recorded one. */
  permission_by?: string | null;
};
export type Situation = {
  today: string; // 2026-12-30
  /** Hosts of every Person-only source in the database, added to the fixed list below. */
  personOnlyHosts: string[];
  /** The exact addresses a "feed only" source may be read at. */
  feeds: string[];
  autoAddPaused: boolean;
};
export type Answer = { ok: true } | { ok: false; why: string };

export const TERMS_LAST_DAYS = 92;

// Firms whose own sites, in any country, are for the owner only. A match on any part of the host name refuses it.
const FIRMS = ["mckinsey", "bain", "pwc", "kpmg", "gartner", "strategyand"];
// Other sites only the owner reads, including everything under them.
export const PERSON_ONLY_SITES = ["tcs.com", "weforum.org", "openai.com", "salesforce.com", "mistral.ai", "x.ai", "ycombinator.com", "carta.com", "forbes.com"];
// Only this exact host. AWS documentation lives under it, on docs.aws.amazon.com, and is openly licensed.
const PERSON_ONLY_EXACT = ["aws.amazon.com"];

const bare = (host: string) => host.toLowerCase().replace(/\.+$/, "").replace(/^www\./, "");

const isFirm = (host: string) => bare(host).split(".").some((part) => FIRMS.includes(part));

export function isPersonOnly(host: string, more: string[] = []): boolean {
  const name = bare(host);
  return isFirm(name) || PERSON_ONLY_SITES.some((site) => name === site || name.endsWith(`.${site}`)) || PERSON_ONLY_EXACT.includes(name) || more.some((other) => bare(other) === name);
}

export function mayRead(source: Source, address: string, now: Situation): Answer {
  const no = (why: string): Answer => ({ ok: false, why });
  const url = URL.canParse(address) ? new URL(address) : null;
  if (!url || url.protocol !== "https:" || url.username || url.password || url.port) return no("The address is not a plain https address");
  // A company's written permission opens its own exact host and nothing else. The firms above never open.
  const permitted = source.permission_by && source.lane === "ask_first" && source.allowed_hosts.includes(url.hostname) && !isFirm(url.hostname) && !now.personOnlyHosts.some((host) => bare(host) === bare(url.hostname));
  if (!permitted && isPersonOnly(url.hostname, now.personOnlyHosts)) return no("Only the owner reads this site");
  if (!source.lane) return no("The source has no lane yet");
  if (source.lane === "person_only") return no("Only the owner reads this source");
  if (!source.switched_on) return no("The source is switched off");
  if (source.stopped_on) return no("The owner stopped this publisher");
  if (source.terms_changed_on) return no("Its terms have changed, and nobody has checked them yet");
  const age = source.terms_checked ? (Date.parse(now.today) - Date.parse(source.terms_checked)) / 86_400_000 : NaN;
  if (!(age >= 0)) return no("Its terms have not been checked");
  if (age > TERMS_LAST_DAYS) return no(`Its terms were last checked more than ${TERMS_LAST_DAYS} days ago`);
  if (source.lane === "ask_first") {
    if (source.clearance === "withdrawn") return no("The owner withdrew clearance");
    if (source.clearance !== "cleared" || !source.cleared_by || !source.cleared_on || !source.basis?.trim()) return no("The owner has not cleared this source");
    if (source.found_by === "scout" && now.autoAddPaused) return no("The owner paused reading newly found publishers");
  }
  if (!source.allowed_hosts.includes(url.hostname)) return no(`${url.hostname} is not on this source's list of hosts`);
  if (source.feed_only && !now.feeds.includes(url.href)) return no("Only this source's feed may be read, not the pages it links to");
  return { ok: true };
}
