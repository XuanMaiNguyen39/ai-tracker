# Decision log

Decisions D1 to D16 and the owner's decisions of 30 December 2026 are recorded, with reasons, in the
[architecture's "Decisions and coverage" tab](https://claude.ai/artifact/LYfoCZyURu99XzW1bhsyN1#87b38aef-a9cd).
They are not copied here, so there is one version of each. Decisions made while building are added below.

| # | Date | Decision | Why |
|---|---|---|---|
| B1 | 2026-12-30 | The confidential-names list stays in an untracked file, `.confidential-names` | The list is itself confidential |
| B2 | 2026-12-30 | Protection is set to "All Deployments" before anything is deployed | Vercel's default leaves the production address open to anyone ([docs](https://vercel.com/docs/deployment-protection)) |
| B3 | 2026-12-30 | Package 0 uses Vercel's free plan. Pro starts with the first scheduled run (D14) | "All Deployments" protection is on every plan, so the gate can be met at no cost |
| B4 | 2026-12-30 | Sign in with Vercel uses a one-time code check (PKCE) and no client secret. It asks for the account id only | One less key to store and replace. Only the owner's id is let in |
| B5 | 2026-12-30 | Sign-in is checked before every request and again inside each page | One missed check does not expose a page |
| B6 | 2026-12-30 | The GitHub repository is public, and work is only ever added to it | The owner's choice. The website and its data stay private. Checks run on uploads by the owner's account, not on strangers' proposals |
| B7 | 2026-12-30 | The rules live in the database as well as the code | A mistake in a page or an agent cannot raise a label, change a frozen issue or publish an unchecked text |
| B8 | 2026-12-30 | Scores, evidence, frozen issues, corrections and calls are only ever added. A corrected figure is a new revision | Readers can always see what was said and when. It also means sample data must never go into the live database |
| B9 | 2026-12-30 | Anything that rests on a source only the owner may read is marked, and a second, stricter set of views leaves it out | A public site could be opened later without showing that material |
| B10 | 2026-12-30 | Tests run on a small Postgres inside the test itself, and again on real Postgres 18 on GitHub | Nothing to install on the Mac, and the version Neon uses is still tested |
| B11 | 2026-12-30 | Only the owner can add a scoring version, and one that has been used cannot change | Old scores keep the meaning they had |
| B12 | 2026-12-30 | A saved reading note must be complete, or marked "nothing new" or "skipped" | An empty note cannot become evidence |
| B13 | 2026-12-30 | The screens are judged on the real developments from the approved design. Made-up data is for automatic tests only | The owner asked for it. The real records stay in `private/`, outside Git, because some figures have limits on reuse |
| B14 | 2026-12-30 | The owner's four settings: a twelve-month calendar, at most five highlights a month, a possible Gold held at Promising unless the blind score also reaches Gold, and "stalled" after three months with no new evidence | Proposed at package 1's gate |
| B15 | 2026-12-30 | A frozen issue is read only from its own copies, and every other view is read live, through the same page code | An old issue can never change when a record does |
| B16 | 2026-12-30 | Evidence shows the month it was published, not the day | Some exact days are not confirmed |
| B17 | 2026-12-30 | Pages read the database on every visit. Saved copies of pages wait until the monthly run exists to refresh them | Simpler, and fast enough for one reader |
| B18 | 2026-12-30 | Each page sends about 142 KB of browser code, above the design's 100 KB target | Nearly all of it is Next.js and React. The tests stop it growing past 200 KB |
| B19 | 2026-12-30 | The website signs in to the database with its own login, which can only read the pages' views. The owner runs the one command that sets it up | If the website were broken into, it could not change a record or read private notes. Claude never reads the address |
| B20 | 2026-12-30 | The collector runs on the owner's Mac, not on Vercel. Only the collector moved | Vercel lists scrapers as never fair use, and its support would not confirm that reading feeds is allowed. The Mac must be on when it runs |
| B21 | 2026-12-30 | One policy gate decides every request, just before it is sent, and again for every redirect. Firms the owner reads are refused by name in the code as well as in the database | A wrong setting in the database cannot open a blocked site |
| B22 | 2026-12-30 | The first collector covers 6 open and 7 cleared sources. Yearly and quarterly data sets, EY's feeds (their addresses were not found) and Cloudflare Radar (needs a token) come later | These cover the monthly run; the rest add little until their next release |
| B23 | 2026-12-30 | Agents have no file tools. The text they need is in the task, cut at 100,000 characters, and the cut is stated | The design gave them read, find and search. Without those there is less to misuse and less to pay for |
| B24 | 2026-12-30 | The Writer also answers through a submit tool, so code checks its text and the Verifier checks its claims. The platform's own grader is not used | One way to answer for all six agents. A typed figure is refused at once instead of being graded |
| B25 | 2026-12-30 | An agent may correct its answer once. After that, good records are kept and bad ones dropped | The design's rule, applied in one place for every agent |
| B26 | 2026-12-30 | The release gates also check that real findings are still recorded, true sentences are not held back and open terms are recognised | An agent that refuses everything would otherwise pass |
| B27 | 2026-12-30 | The practice cases use made-up organisations and are public. The items people score are real, so they stay in `private/calibration.json` | The repository is public |
| B28 | 2026-12-30 | The Lead, Researcher, Synthesiser and Tester are retired. Their instructions are kept in `prompts/retired/` | The pipeline does the Lead's job, and nothing uses the others |
| B29 | 2026-12-30 | The Scout keeps an open network and a list of sites it never searches, not a list of sites it may search | Anthropic's security guide prefers an allowed list, but finding unknown publishers is the Scout's whole job. It holds no other tool, no login and nothing private, and everything it suggests is checked before use |
| B30 | 2026-12-30 | The agents live in the Console's "Default" workspace, with no workspace spend limit | The owner's choice. Spending is held by each session's limit and the total in the code |
| B31 | 2026-12-31 | The monthly research starts by a command on the owner's Mac, after the collector | The texts are there, and no lasting Claude key has to be stored online. The Mac must be on |
| B32 | 2026-12-31 | One research run covers both collections of a month, and saves each finished piece at once | Topics need all sources together. A stopped run carries on without paying twice |
| B33 | 2026-12-31 | "Enough evidence" to score means a measured figure, or something firmer than a company's own announcement. Funding never counts | The design left the line open. Everything else stays "Not scored yet" |
| B34 | 2026-12-31 | Research stops before scoring until the Scorer has been compared with 30 items scored by people | People must score without seeing the agents' answer, and an agent is not used for real work before its test |
| B35 | 2026-12-31 | Agents never see evidence taken from the approved screens for firms only the owner reads. Items that rest on it keep their trial score | It may hold a firm's own words |
| B36 | 2026-12-31 | The website can now record the owner's decisions, through two database functions only. This replaces "can only read" in B19 | It still cannot change any other record or read private notes |
| B37 | 2026-12-31 | A headline without a text is counted but not sent to an agent | It can prove nothing, so it is not worth paying for |
| B38 | 2027-01-01 | My Radar is the first page, with Signals, Ideas, Skills, a page for every theme, and the owner's desk. The first dashboard is kept at `/old`, and no new menu leads there | The approved change of direction. Nothing is deleted |
| B39 | 2027-01-01 | The desk works on the oldest month that is still open. A month closes by itself on day 8 of the next one at 18:00 New Zealand time. That is checked whenever the desk is opened and before each run | No clock has to run online. Nothing can be changed late, because the check comes first |
| B40 | 2027-01-01 | Nobody can type a chance. Taking a signal out, or rejecting it, makes the code work the chance out again in the same step, or nothing is saved | The number must always follow from the signals behind it |
| B41 | 2027-01-01 | Start opens the month and the reading list. Reading the open sources still begins with a command on the owner's Mac, and the page says so | See B31. The website holds no key that could start agents |
| B42 | 2027-01-01 | The register holds 50 sources: 19 open, 10 the owner cleared, 15 only the owner reads, and 6 switched off. A page that is only cited by an older figure is not listed | A source is listed when a decision about it is on record |
| B43 | 2027-01-01 | Months for sources that come a few times a year are first guesses: Carta in January, April, July and October; Y Combinator in March, June, September and December; Forbes in April | Their own dates are not fixed. Change them in `web/collector/register.ts` |
| B44 | 2027-01-01 | Written permission opens one site for the pages the owner picks, never for the firms on the never-automate list | The rule on those firms has no exception |
| B45 | 2027-01-01 | A quiet month on the timeline is named by its newest rated signal, or its newest listed one | A month called "Update" says nothing |
| B46 | 2027-01-01 | Figures from a publisher that allows exact quotes only stay off the website until the owner supplies the exact sentence. Records already online were hidden with the reason, not deleted | The publisher's terms |
| B47 | 2027-01-01 | Every change to the online database is tried on a Neon copy first, and an untouched copy is kept | The first tries found a missing source and a dropped connection, and no real record was touched |
| B48 | 2027-01-01 | The pages use the approved design's own styles, drawings and timings instead of a rebuild of them. Anything the site adds is in `web/src/app/extra.css`. Left out: made-up timeline moves, and figures whose publisher allows exact quotes only. Added: Desk in the menu | The owner asked for an exact match |
| B49 | 2027-01-01 | The radar also searches 218 companies: US filings of 109 by their fixed number, three more sites, and the headlines already collected. Filings by Gartner are left out | The owner asked for it. Gartner is on the never-automate list, and that rule has no exception |
| B50 | 2027-01-01 | The register holds 56 sources: 19 open, 16 the owner cleared, 15 only the owner reads, and 6 switched off. Three of the six new ones are read only page by page, when the owner picks a page | The owner cleared all six after their terms were checked again |
| B51 | 2027-01-01 | Code ranks the company search before any agent reads: one event counts once, more separate sources first, then themes short of evidence, and no company more than two places. It needs an approved theme phrase. Up to 55 places are added to the 45 there were | Filling unused places with weaker finds would spend money for little |
| B52 | 2027-01-01 | Agents may spend up to $34 a month, and the automatic run up to $25 | The owner chose to read about 100 documents a month, for about $59 in all |
| B53 | 2027-01-02 | The checker is told that a publisher which ran its own survey has a reason to hold the data | The old words were unclear, and it once refused a sound report. All agent checks that do not need people passed afterwards |
| B54 | 2027-01-02 | December's new signals are background: they show as evidence on every page, and no theme's chance moves. Chances first move with the February update | The owner approved that rule with the starting chances |
| B55 | 2027-01-02 | Theme pages have a third list, "Also new", for signals that point neither for nor against the prediction | Without it, new signals about a theme would not show on its page |
| B56 | 2027-01-02 | Words the checker questioned are corrected to match the source and checked again before a signal is listed. The ratings are not reviewed by a person yet | Nothing unchecked is shown as fact |
