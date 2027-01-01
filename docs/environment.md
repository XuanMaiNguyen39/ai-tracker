# Environment guide

## Status

| Part | State on 1 January 2027 |
|---|---|
| Claude Code project | Ready |
| `ant` and `uv` on this Mac | Installed (2.24.0 and 0.14.0) |
| Agent files | Six agents, version 1 (package 4, handed over 31 December 2026). Results in `docs/agents/` |
| Monthly run | Built and tested with pretend agents (package 5, in progress). See `docs/runbooks/package-5-monthly-run.md` |
| Console sign-in | Working, in the "Default" workspace by the owner's choice |
| Agents and cloud environments | Created on 30 December 2026. Their ids are in `claude-lock.json`, on this Mac only |
| Release gates | All that can run have passed, for $1.05. One is open: it needs 30 items scored by people |
| Schedule | None. It belongs to the application (package 5) |
| GitHub | Public repository `ai-tracker`, by the owner's choice. Work is added, never deleted or force-pushed |
| Node.js 26.15.1 and GitHub's `gh` 2.108.0 | Installed in `~/.local/opt`, linked from `~/.local/bin` |
| Website (`web/`) | Online on Vercel's free plan with every address locked. The owner's sign-in works (package 0 accepted) |
| Screens (`web/src/`) | All reading screens, search and a look-only owner's desk are built, tested and online behind the lock (package 2, accepted 30 December 2026) |
| On My Radar (`web/src/app/`) | The radar, Signals, Ideas, Skills, a page for each theme, the owner's desk and Sources are built, tested and online behind the lock since 1 January 2027 |
| Neon's command-line tool 9.26.0 | Installed with `npm i -g neon`. Signed in through the browser, and linked to the trial project (`web/.neon`, not in Git). To undo: `neon profile remove DEFAULT`, then `npm rm -g neon` |
| Database (`web/db/`) | Tables, rules, access roles and made-up sample data are written and tested. The online trial database on Neon's free plan holds the private trial records |
| Collector (`web/collector/`) | Working, on this Mac only (package 3). First real reading on 30 December 2026: all 13 sources answered, and titles, links and dates went into the online database. `npm run collect -- only <source>` reads one again |
| Secrets scan before each commit | Working. Turn it on in a new copy with `git config core.hooksPath .githooks` |

## What each tool does
- **Claude Code** is where the project is built and changed.
- **Claude Managed Agents** runs the research agents on Anthropic's servers.
- **`ant`** is Anthropic's command-line tool. It signs you in and creates the agents.
- **`uv`** runs the project's Python script and fetches the libraries it needs.

## First-time setup
1. At https://platform.claude.com, make sure there is credit.
2. In Terminal, run `ant auth login` and choose a workspace. No API key is needed.
3. `uv run research.py check` confirms the connection.
4. `uv run research.py sync --yes` creates the agents. It is free.
5. In `web/`, `npm run agents:test -- --yes` runs the release gates. It stops starting work before the total could pass $6.

If Claude Code says its own `/login` is expiring or has ended, run `/login` before going on, or it can switch to the `ant` sign-in without asking, which sends the conversation to your Console organization and bills it.

## Commands
Run these in the project folder.

| Command | What it does | Costs money |
|---|---|---|
| `uv run research.py check` | Checks the connection and models | No |
| `uv run research.py sync` | Previews agent changes. Add `--yes` to make them | No |
| `uv run research.py render` | Rebuilds the agent files after a change to `settings.yaml` or `prompts/` | No |
| `npm run agents:tools` (in `web/`) | Rebuilds the submit tools after a change to the record checks. Run `render` next | No |
| `npm run agents:test` (in `web/`) | Lists the release gates. Add `-- --yes` to run them with the real agents | Only with `--yes` |

Results of the gates land in `runs/calibration/`, with every session's cost.

## Website commands
Run these in `web/`. All are free.

| Command | What it does |
|---|---|
| `npm ci --ignore-scripts` | Installs the exact library versions in `package-lock.json` |
| `npm test` | Tests sign-in, scoring, record formats and every database rule, on a throwaway database |
| `npm run typecheck` | Checks that the parts of the code fit together |
| `DATABASE_URL=... npm run db:migrate` | Builds or updates the online database. Without an address it only tries the steps on a throwaway one |
| `npm run db:local -- sample` | Builds a throwaway database of made-up records in `web/.local/`. Use `trial` for the private real ones |
| `npm run db:online -- moves` | Runs the database steps that are new and adds the market moves that are not online yet. Safe to run twice |
| `npm run db:online -- update` | Brings an online database that holds the first version up to On My Radar. It deletes nothing, and undoes its additions if it is interrupted. Keep the Mac's lid open. Already done on 1 January 2027 |
| `npm run db:online` | The owner runs this once, to fill a new Neon database with the trial records and connect the website |
| `npm run build && npm run test:site` | Builds the site, then visits it as a stranger and as the owner. It opens every page in Chrome at three sizes and checks accessibility and each special state |

GitHub runs the same checks, plus the secrets scan, on every upload (`.github/workflows/checks.yml`).

## Choices to know about
- **Internet:** five agents have none. The Scout can search but not open a page, and never sees results from the sites in `never_search`.
- **Tools:** an agent can only send a record to code that checks it. It cannot write files, run commands or change the database.
- **Dynamic workflows and async tools are off.** They add cost and make the limits less exact.
- **Stored data:** Anthropic keeps run transcripts until they are deleted. Don't put confidential material in requests.

## Still open
See `docs/runbooks/package-0-owner-setup.md`.

## Remove everything
1. In the Console, archive the six agents and two environments, and delete the sessions.
2. `ant auth logout` signs this Mac out.
3. Delete `ant`, `uv`, `uvx`, `node`, `npm`, `npx` and `gh` from `~/.local/bin`, the Node and `gh` folders from `~/.local/opt`, then this folder.
