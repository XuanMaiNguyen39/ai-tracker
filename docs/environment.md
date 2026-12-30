# Environment guide

## Status

| Part | State on 30 December 2026 |
|---|---|
| Claude Code project | Ready |
| `ant` and `uv` on this Mac | Installed (2.24.0 and 0.14.0) |
| Agent files | Written and checked against Anthropic's published file format |
| Console workspace and sign-in | Waiting for the owner |
| Agents and cloud environment | Not created. These agent files predate the approved design and are replaced in package 4, so don't run `sync` yet |
| Tests that use the agents | Not run yet, so nothing below is proven end to end |
| Schedule | Not created. The schedule test creates it and pauses it straight away |
| GitHub | Public repository `ai-tracker`, by the owner's choice. Work is added, never deleted or force-pushed |
| Node.js 26.15.1 and GitHub's `gh` 2.108.0 | Installed in `~/.local/opt`, linked from `~/.local/bin` |
| Website (`web/`) | Online on Vercel's free plan with every address locked. The owner's sign-in works (package 0 accepted) |
| Screens (`web/src/`) | All reading screens, search and a look-only owner's desk are built, tested and online behind the lock (package 2, accepted 30 December 2026) |
| Neon's command-line tool 9.26.0 | Installed with `npm i -g neon`. Signed in through the browser, and linked to the trial project (`web/.neon`, not in Git). To undo: `neon profile remove DEFAULT`, then `npm rm -g neon` |
| Database (`web/db/`) | Tables, rules, access roles and made-up sample data are written and tested. The online trial database on Neon's free plan holds the private trial records |
| Collector (`web/collector/`) | Built and tested with made-up pages (package 3, waiting for the owner). It has not read a real source yet |
| Secrets scan before each commit | Working. Turn it on in a new copy with `git config core.hooksPath .githooks` |

## What each tool does
- **Claude Code** is where the project is built and changed.
- **Claude Managed Agents** runs the research agents on Anthropic's servers.
- **`ant`** is Anthropic's command-line tool. It signs you in and creates the agents.
- **`uv`** runs the project's Python script and fetches the libraries it needs.

## First-time setup
1. At https://platform.claude.com, make sure there is credit. Create a workspace called `ai-tracker` and give it a $10 monthly spend limit.
2. In Terminal, run `ant auth login` and choose that workspace. No API key is needed.
3. `uv run research.py check` confirms the connection.
4. `uv run research.py sync --yes` creates the agents.
5. `uv run research.py test --yes` runs the tests. The caps add up to $4, and the script won't start a test that could take the total past $5. Each run can end slightly over its cap.

If Claude Code says its own `/login` is expiring or has ended, run `/login` before going on, or it can switch to the `ant` sign-in without asking, which sends the conversation to your Console organization and bills it.

## Commands
Run these in the project folder.

| Command | What it does | Costs money |
|---|---|---|
| `uv run research.py check` | Checks the connection and models | No |
| `uv run research.py sync` | Previews agent changes. Add `--yes` to make them | No |
| `uv run research.py run "your request" --yes` | Starts a research run, shows progress and saves the files | Yes |
| `uv run research.py watch SESSION` | Goes back to a run that is still going | No extra |
| `uv run research.py collect SESSION` | Downloads a run's files again | No |
| `uv run research.py stop SESSION` | Stops a run | No |
| `uv run research.py costs` | Shows what each run cost | No |
| `uv run research.py test --yes` | Runs the setup tests | Yes |
| `uv run research.py schedule pause` | Pauses the schedule | No |
| `uv run research.py cleanup --yes` | Deletes test runs and test files from the workspace | No |

Results land in `runs/`, one folder per run: `report.md`, `evidence-log.csv` and the agents' working files.

## Website commands
Run these in `web/`. All are free.

| Command | What it does |
|---|---|
| `npm ci --ignore-scripts` | Installs the exact library versions in `package-lock.json` |
| `npm test` | Tests sign-in, scoring, record formats and every database rule, on a throwaway database |
| `npm run typecheck` | Checks that the parts of the code fit together |
| `DATABASE_URL=... npm run db:migrate` | Builds or updates the online database. Without an address it only tries the steps on a throwaway one |
| `npm run db:local -- sample` | Builds a throwaway database of made-up records in `web/.local/`. Use `trial` for the private real ones |
| `npm run db:online` | The owner runs this once, to fill a new Neon database with the trial records and connect the website |
| `npm run build && npm run test:site` | Builds the site, then visits it as a stranger and as the owner. It opens every page in Chrome at three sizes and checks accessibility and each special state |

GitHub runs the same checks, plus the secrets scan, on every upload (`.github/workflows/checks.yml`).

## Choices to know about
- **Websites:** agents reach only the sites in `settings.yaml`. That is a small test list until the product brief sets the real one.
- **File boundaries:** Managed Agents has no setting I found for limiting which files an agent can write. The instructions set the rule, and `research.py` checks every write after each run.
- **Dynamic workflows and async tools are off.** They let agents do more at once, but they add cost and make the caps less exact. Revisit them for much larger research jobs.
- **The schedule** runs only the small test helper for now, because there is no research topic yet.
- **Stored data:** Anthropic keeps run transcripts until they are deleted. Don't put confidential material in requests.

## Still open
See `docs/runbooks/package-0-owner-setup.md`.

## Remove everything
1. `uv run research.py cleanup --all --yes` permanently archives the agents, environment and schedule, and deletes the test runs and files. It does not delete real research runs. Delete those in the Console.
2. `ant auth logout` signs this Mac out.
3. Delete `ant`, `uv`, `uvx`, `node`, `npm`, `npx` and `gh` from `~/.local/bin`, the Node and `gh` folders from `~/.local/opt`, then this folder.
