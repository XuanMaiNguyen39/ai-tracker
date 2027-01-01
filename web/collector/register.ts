// The source register: who may be read, how, and on what basis. Decided by the owner on 30 December 2026.
// The reasons are in the architecture's Vendor plan and Start-up plan. Changing a line here changes what may be read,
// so it needs the owner's word first.
import type { Db } from "../db/migrate.ts";
import { TERMS } from "./terms.ts";

const DECIDED = "2026-12-30";
const PRIVATE_USE = "for private, non-commercial use";

/** The exact addresses each adapter starts from. A "feed only" source may be read at these and nowhere else. */
export const ADDRESSES: Record<string, string[]> = {
  "google-cloud-notes": ["https://docs.cloud.google.com/feeds/gcp-release-notes.xml"],
  "aws-docs": ["https://docs.aws.amazon.com/bedrock/latest/userguide/bedrock-ug.rss"],
  epoch: ["https://epoch.ai/data/all_ai_models.csv"],
  "hiring-lab": ["https://raw.githubusercontent.com/hiring-lab/ai-tracker/main/AI_posting.csv"],
  nvidia: ["https://nvidianews.nvidia.com/releases.xml"],
  microsoft: ["https://blogs.microsoft.com/feed/", "https://www.microsoft.com/en-us/research/feed/"],
  google: ["https://blog.google/robots.txt", "https://blog.google/innovation-and-ai/technology/ai/rss/"],
  "anthropic-notes": ["https://platform.claude.com/docs/en/release-notes/feed.xml"],
  techcrunch: ["https://techcrunch.com/category/artificial-intelligence/feed/"],
  "hacker-news": ["https://hacker-news.firebaseio.com/v0/beststories.json"],
  samsung: ["https://news.samsung.com/robots.txt", "https://news.samsung.com/global/feed"],
  "hugging-face": ["https://huggingface.co/robots.txt", "https://huggingface.co/blog/feed.xml"],
  accenture: ["https://newsroom.accenture.com/robots.txt", "https://newsroom.accenture.com/sitemap.xml"],
  vercel: ["https://vercel.com/blog/the-state-of-production-ai-in-2026"],
};

type Row = Record<string, unknown> & { id: string };
const open = (id: string, name: string, publisher: string, view: string, url: string, more: Record<string, unknown>): Row =>
  ({ id, name, publisher, publisher_view: view, url, lane: "open", clearance: "none", terms_checked: DECIDED, storage_rule: "may_store_text", read_every: "month", ...more });
const cleared = (id: string, name: string, publisher: string, view: string, url: string, basis: string, more: Record<string, unknown>): Row =>
  ({ id, name, publisher, publisher_view: view, url, lane: "ask_first", clearance: "cleared", cleared_by: "The owner", cleared_on: DECIDED, basis: `${basis}. Cleared ${PRIVATE_USE}`, terms_checked: DECIDED, storage_rule: "metadata_only", read_every: "month", ...more });
const personOnly = (id: string, name: string, publisher: string, view: string, url: string, order: number, more: Record<string, unknown> = {}): Row =>
  ({ id, name, publisher, publisher_view: view, url, lane: "person_only", clearance: "none", route: "owner_reads", storage_rule: "notes_only", allowed_hosts: [], adapter: null, read_every: "month", reading_order: order, ...more });

const RULES: Row[] = [
  // Automatic: open licences and public records
  open("arxiv", "arXiv papers", "arXiv", "researcher", "https://arxiv.org", { route: "api", adapter: "arxiv", allowed_hosts: ["export.arxiv.org"], rate_limit: "One request every 3 seconds", terms_url: "https://info.arxiv.org/help/api/tou.html" }),
  open("sec-edgar", "US company filings", "US SEC filings", "government", "https://www.sec.gov", { route: "api", adapter: "sec", allowed_hosts: ["data.sec.gov", "www.sec.gov"], contact_required: true, rate_limit: "At most 10 requests a second", terms_url: "https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data" }),
  open("google-cloud-notes", "Google Cloud release notes", "Google Cloud", "vendor", "https://docs.cloud.google.com/release-notes", { route: "feed", adapter: "feed", allowed_hosts: ["docs.cloud.google.com"], credit_line: "Google Cloud, CC BY 4.0", terms_url: "https://developers.google.com/terms/site-policies" }),
  open("aws-docs", "AWS documentation changes", "AWS documentation", "vendor", "https://docs.aws.amazon.com", { route: "feed", adapter: "feed", allowed_hosts: ["docs.aws.amazon.com"] }),
  open("epoch", "Epoch AI model data", "Epoch AI", "researcher", "https://epoch.ai/data", { route: "data_file", adapter: "epoch", allowed_hosts: ["epoch.ai"], credit_line: "Epoch AI, CC BY 4.0", terms_url: "https://epoch.ai/data" }),
  open("hiring-lab", "Indeed Hiring Lab AI tracker", "Indeed Hiring Lab", "researcher", "https://github.com/hiring-lab/ai-tracker", { route: "data_file", adapter: "hiring-lab", allowed_hosts: ["raw.githubusercontent.com"], credit_line: "Indeed Hiring Lab, CC BY 4.0", terms_url: "https://github.com/hiring-lab/ai-tracker" }),
  open("anthropic-index", "Anthropic Economic Index", "Anthropic Economic Index", "vendor", "https://huggingface.co/datasets/Anthropic/EconomicIndex", { route: "data_file", allowed_hosts: ["huggingface.co"], credit_line: "Anthropic Economic Index", storage_rule: "metadata_only" }),
  open("state-of-ai", "State of AI Report", "State of AI Report", "researcher", "https://www.stateof.ai", { route: "single_page", allowed_hosts: ["www.stateof.ai"], credit_line: "State of AI Report, CC BY 4.0", read_every: "year" }),
  open("sec-form-d", "US start-up funding", "US SEC Form D data", "government", "https://www.sec.gov/data-research/sec-markets-data/form-d-data-sets", { route: "data_file", allowed_hosts: ["www.sec.gov"], contact_required: true, read_every: "quarter", start_up_source: true }),
  open("github-graph", "GitHub Innovation Graph", "GitHub Innovation Graph", "vendor", "https://github.com/github/innovationgraph", { route: "data_file", allowed_hosts: ["raw.githubusercontent.com"], read_every: "quarter" }),
  open("stack-overflow", "Stack Overflow survey", "Stack Overflow", "researcher", "https://survey.stackoverflow.co", { route: "data_file", allowed_hosts: ["survey.stackoverflow.co"], credit_line: "Stack Overflow, ODbL 1.0", storage_rule: "metadata_only", read_every: "year" }),
  // Cleared by the owner on 31 December 2026
  open("bank-of-england", "Bank of England", "Bank of England", "government", "https://www.bankofengland.co.uk", { route: "single_page", allowed_hosts: ["www.bankofengland.co.uk"], storage_rule: "metadata_only" }),
  open("eurostat", "Eurostat", "Eurostat", "government", "https://ec.europa.eu/eurostat", { route: "data_file", allowed_hosts: ["ec.europa.eu"], credit_line: "Eurostat", read_every: "year" }),
  open("gov-uk", "GOV.UK", "GOV.UK", "government", "https://www.gov.uk", { route: "single_page", allowed_hosts: ["www.gov.uk"], credit_line: "Contains public sector information licensed under the Open Government Licence v3.0" }),
  open("ncsc-nz", "New Zealand cyber agency", "NCSC New Zealand", "government", "https://www.ncsc.govt.nz", { route: "single_page", allowed_hosts: ["www.ncsc.govt.nz"], credit_line: "NCSC New Zealand, CC BY 4.0" }),
  open("ncsc-uk", "UK cyber agency", "NCSC UK", "government", "https://www.ncsc.gov.uk", { route: "single_page", allowed_hosts: ["www.ncsc.gov.uk"], credit_line: "Contains public sector information licensed under the Open Government Licence v3.0" }),
  open("cisa", "US cyber agency", "CISA", "government", "https://github.com/cisagov/kev-data", { route: "data_file", allowed_hosts: ["raw.githubusercontent.com"] }),
  open("our-world-in-data", "Our World in Data", "Our World in Data", "researcher", "https://ourworldindata.org", { route: "data_file", allowed_hosts: ["ourworldindata.org"], credit_line: "Our World in Data, CC BY 4.0", storage_rule: "metadata_only", read_every: "year" }),
  open("us-census", "US Census Bureau", "US Census Bureau", "government", "https://www.census.gov", { route: "data_file", allowed_hosts: ["www.census.gov"], storage_rule: "metadata_only" }),
  // Agreed, but each one needs something first, so all of these are switched off
  open("cloudflare-radar", "Cloudflare Radar", "Cloudflare Radar", "vendor", "https://radar.cloudflare.com", { route: "api", switched_on: false, storage_rule: "metadata_only" }),
  open("eur-lex", "EUR-Lex", "EUR-Lex", "government", "https://eur-lex.europa.eu", { route: "api", switched_on: false, storage_rule: "metadata_only" }),
  open("gdelt", "GDELT", "GDELT", "researcher", "https://www.gdeltproject.org", { route: "api", switched_on: false, storage_rule: "metadata_only" }),
  open("microsoft-docs", "Microsoft documentation", "Microsoft documentation", "vendor", "https://github.com/MicrosoftDocs", { route: "data_file", switched_on: false, storage_rule: "metadata_only" }),
  open("openalex", "OpenAlex", "OpenAlex", "researcher", "https://openalex.org", { route: "api", switched_on: false, storage_rule: "metadata_only" }),
  open("openrouter", "OpenRouter", "OpenRouter", "vendor", "https://openrouter.ai", { route: "api", switched_on: false, storage_rule: "metadata_only" }),

  // One click: cleared by the owner
  cleared("nvidia", "NVIDIA newsroom", "NVIDIA", "vendor", "https://nvidianews.nvidia.com", "Its feeds are offered for individual, non-commercial use", { route: "feed", adapter: "feed", feed_only: true, allowed_hosts: ["nvidianews.nvidia.com"], terms_url: "https://www.nvidia.com/en-us/about-nvidia/rss/" }),
  cleared("microsoft", "Microsoft blogs", "Microsoft", "vendor", "https://blogs.microsoft.com", "Its terms allow personal and non-commercial use", { route: "feed", adapter: "feed", feed_only: true, allowed_hosts: ["blogs.microsoft.com", "www.microsoft.com"], terms_url: "https://www.microsoft.com/en-us/legal/terms-of-use" }),
  cleared("google", "Google AI blog", "Google", "vendor", "https://blog.google", "Its terms ask programs to follow robots.txt, which is checked every time", { route: "feed", adapter: "feed-after-robots", feed_only: true, allowed_hosts: ["blog.google"], terms_url: "https://policies.google.com/terms?hl=en-US" }),
  cleared("anthropic-notes", "Claude Platform release notes", "Anthropic", "vendor", "https://platform.claude.com/docs/en/release-notes/overview", "The page offers a feed to subscribe to. Treating that as permission is our reading", { route: "feed", adapter: "feed", feed_only: true, allowed_hosts: ["platform.claude.com"], terms_url: "https://platform.claude.com/docs/en/release-notes/overview" }),
  cleared("techcrunch", "TechCrunch AI feed", "TechCrunch", "press", "https://techcrunch.com", "Its feed may be shown with credit and a link", { route: "feed", adapter: "headlines", feed_only: true, allowed_hosts: ["techcrunch.com"], start_up_source: true, credit_line: "TechCrunch", terms_url: "https://techcrunch.com/rss-terms-of-use" }),
  cleared("hacker-news", "Hacker News", "Hacker News", "press", "https://news.ycombinator.com", "Its public API is published for developers. Treating that as permission is our reading", { route: "api", adapter: "hacker-news", allowed_hosts: ["hacker-news.firebaseio.com"], start_up_source: true, terms_url: "https://github.com/HackerNews/API" }),
  cleared("vercel", "Vercel public reports", "Vercel", "vendor", "https://vercel.com/blog", "Its policy does not clearly allow machine reading, so the owner's clearance is the basis", { route: "single_page", adapter: "pages", allowed_hosts: ["vercel.com"], terms_url: "https://vercel.com/legal/acceptable-use-policy" }),
  cleared("bcg", "BCG publications", "BCG", "consultant", "https://www.bcg.com", "Its terms allow one copy for personal, non-commercial use. Pages the owner picks, one at a time", { route: "single_page", allowed_hosts: ["www.bcg.com"], terms_url: "https://www.bcg.com/about/terms-of-use" }),
  cleared("deloitte", "Deloitte press room", "Deloitte", "consultant", "https://www.deloitte.com", "Its terms allow informational, non-commercial use with credit. Pages the owner picks, one at a time", { route: "single_page", allowed_hosts: ["www.deloitte.com"], credit_line: "Deloitte", terms_url: "https://www.deloitte.com/global/en/legal/legal.html" }),
  cleared("ey", "EY headlines", "EY", "consultant", "https://www.ey.com", "Its feeds are offered for private, non-commercial use. Headlines and links only", { route: "feed", feed_only: true, switched_on: false, allowed_hosts: ["www.ey.com"], terms_url: "https://www.ey.com/en_us/legal-and-privacy/legal-statement" }),
  // Cleared by the owner on 1 January 2027, with the wider company search
  cleared("accenture", "Accenture newsroom", "Accenture", "consultant", "https://newsroom.accenture.com", "Its terms allow one copy for personal, non-commercial use", { cleared_on: "2027-01-01", route: "single_page", adapter: "accenture", allowed_hosts: ["newsroom.accenture.com"] }),
  cleared("samsung", "Samsung newsroom", "Samsung", "vendor", "https://news.samsung.com/global", "Its terms allow copies for personal, informational and non-commercial use, and the site offers a feed", { cleared_on: "2027-01-01", route: "feed", adapter: "feed-after-robots", feed_only: true, allowed_hosts: ["news.samsung.com"] }),
  cleared("hugging-face", "Hugging Face blog", "Hugging Face", "vendor", "https://huggingface.co/blog", "Its terms set no limit on personal or automated reading that we could find", { cleared_on: "2027-01-01", route: "single_page", adapter: "hugging-face", allowed_hosts: ["huggingface.co"] }),
  cleared("capgemini", "Capgemini", "Capgemini", "consultant", "https://www.capgemini.com", "Its terms allow copies for personal and non-commercial use. Pages the owner picks, one at a time", { cleared_on: "2027-01-01", route: "single_page", allowed_hosts: ["www.capgemini.com"] }),
  cleared("kearney", "Kearney", "Kearney", "consultant", "https://www.kearney.com", "Its terms allow one copy for personal use. Pages the owner picks, one at a time", { cleared_on: "2027-01-01", route: "single_page", allowed_hosts: ["www.kearney.com"] }),
  cleared("oliver-wyman", "Oliver Wyman", "Oliver Wyman", "consultant", "https://www.oliverwyman.com", "Its terms allow copies on one computer for internal use. Pages the owner picks, one at a time", { cleared_on: "2027-01-01", route: "single_page", allowed_hosts: ["www.oliverwyman.com"] }),

  // Read by the owner, never by software
  personOnly("mckinsey", "McKinsey insights", "McKinsey", "consultant", "https://www.mckinsey.com", 1),
  personOnly("bain", "Bain insights", "Bain", "consultant", "https://www.bain.com", 2),
  personOnly("pwc", "PwC insights", "PwC", "consultant", "https://www.pwc.com", 3, { link_rule: "home_page_only" }),
  personOnly("kpmg", "KPMG insights", "KPMG", "consultant", "https://kpmg.com", 4),
  personOnly("gartner", "Gartner newsroom", "Gartner", "consultant", "https://www.gartner.com", 5),
  personOnly("openai", "OpenAI news", "OpenAI", "vendor", "https://openai.com/news", 6, { may_ask: true }),
  personOnly("aws-whats-new", "AWS What's New", "AWS news", "vendor", "https://aws.amazon.com/new", 7, { may_ask: true }),
  personOnly("salesforce-news", "Salesforce news", "Salesforce", "vendor", "https://www.salesforce.com/news", 8, { may_ask: true }),
  personOnly("mistral", "Mistral news", "Mistral", "vendor", "https://mistral.ai/news", 9, { may_ask: true }),
  personOnly("xai", "xAI news", "xAI", "vendor", "https://x.ai/news", 10, { may_ask: true }),
  personOnly("yc-requests", "Y Combinator Requests for Startups", "Y Combinator", "press", "https://www.ycombinator.com", 11, { read_every: "quarter", due_months: [3, 6, 9, 12], start_up_source: true }),
  personOnly("carta", "Carta State of Private Markets", "Carta", "researcher", "https://carta.com", 12, { read_every: "quarter", due_months: [1, 4, 7, 10], start_up_source: true }),
  personOnly("forbes-ai-50", "Forbes AI 50", "Forbes", "press", "https://www.forbes.com", 13, { read_every: "year", due_months: [4], start_up_source: true }),
  personOnly("tcs", "TCS", "TCS", "vendor", "https://www.tcs.com", 14, { read_every: "quarter", due_months: [2, 5, 8, 11] }),
  personOnly("wef-jobs", "World Economic Forum", "World Economic Forum", "researcher", "https://www.weforum.org", 15, { read_every: "when_new", due_next: "2027-01-01" }),
];

/** The rules above, with the words the owner sees beside each one. */
export const REGISTER: Row[] = RULES.map((row) => {
  const line = TERMS.find(([id]) => id === row.id);
  if (!line) throw new Error(`terms.ts says nothing about ${row.id}`);
  const [, name, checked, covers, say, keep, needs, because, terms] = line;
  return { ...row, name, terms_checked: checked, covers, terms_say: say, how_we_keep: keep, needs_first: needs, basis: row.lane === "ask_first" ? row.basis : because, terms_url: terms };
});

/**
 * Puts the register in the database. What the owner has done on the Sources page wins: it never brings back a source they stopped, switched off or
 * withdrew, never takes back a written permission they recorded, and never sets an older date for the terms. Needs the owner's rights.
 */
export async function syncRegister(db: Db): Promise<void> {
  for (const row of REGISTER) {
    const names = Object.keys(row);
    const keep = ["id", "publisher", "publisher_view", "switched_on", "due_next"];
    const changes = names.filter((name) => !keep.includes(name)).map((name) => `${name} = ${name === "terms_checked" ? "greatest(source.terms_checked, excluded.terms_checked)" : `excluded.${name}`}`);
    await db.query(
      `insert into tracker.source (${names.join(", ")}) values (${names.map((_, i) => `$${i + 1}`).join(", ")})
       on conflict (id) do update set ${changes.join(", ")} where source.clearance <> 'withdrawn' and source.stopped_on is null and source.permission_by is null`,
      Object.values(row),
    );
  }
}
