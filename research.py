"""Commands for the research agents. Run `uv run research.py --help` for the list."""

import argparse
import csv
import datetime as dt
import json
import re
import shutil
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import anthropic
import yaml

ROOT = Path(__file__).resolve().parent
GENERATED = ROOT / "generated"
RUNS = ROOT / "runs"
STATE = ROOT / ".state" / "state.json"
LOCKFILE = ROOT / "claude-lock.json"
OUTPUTS = "/mnt/session/outputs/"
FILES_BETA = ["managed-agents-2026-04-01"]  # needed to list one session's files

# Each role's tools. The lead is the only one that can hand work to others.
ROLES = {
    "researcher": ("Researcher", ["web_search", "web_fetch", "read", "write"],
                   "Answers one research question from primary sources and writes an evidence file. "
                   "Give it the question, today's date and the file path."),
    "verifier": ("Verifier", ["web_search", "web_fetch", "read", "write"],
                 "Independently checks every claim in one evidence file and writes a verification file. "
                 "Give it today's date and both file paths."),
    "synthesiser": ("Synthesiser", ["read", "write", "glob", "grep"],
                    "Writes report.md from verified claims only. Give it the request, the output format "
                    "and the paths of the plan, evidence and verification files."),
    "lead": ("Lead", ["read", "write", "glob", "grep"],
             "Plans the research, assigns it to the team and tracks gaps."),
    "tester": ("Setup tester", ["read", "write"], "Small helper used only to test the setup."),
}
# Which files each role may write, checked after every run.
MAY_WRITE = {
    "Lead": r"plan\.md",
    "Researcher": r"evidence-Q\d+-r[1-3]\.jsonl",
    "Verifier": r"verification-Q\d+-r[1-3]\.jsonl",
    "Synthesiser": r"report\.md",
}
STATUSES = {"Verified", "Partly supported", "Not supported", "Conflicting", "Could not check"}

lock = threading.Lock()


def settings() -> dict:
    return yaml.safe_load((ROOT / "settings.yaml").read_text())


def load_state() -> dict:
    if STATE.exists():
        return json.loads(STATE.read_text())
    return {"sessions": {}, "files": [], "deployment_id": None}


def update_state(change) -> dict:
    """Apply change(state) and save it. Safe when tests run side by side."""
    with lock:
        state = load_state()
        change(state)
        STATE.parent.mkdir(exist_ok=True)
        STATE.write_text(json.dumps(state, indent=2))
        return state


def client() -> anthropic.Anthropic:
    return anthropic.Anthropic(max_retries=5)


def usd(cents) -> str:
    return f"${cents / 100:.2f}"


def budget(cents: int) -> dict:
    return {"type": "limit", "max_list_cost": {"amount": str(int(cents)), "currency": "USD"}}


# ---------- Settings to files, files to agents ----------

def render() -> None:
    """Turn settings.yaml and prompts/ into the files that `ant apply` reads."""
    cfg = settings()
    shared = (ROOT / "prompts/_shared.md").read_text()
    for slot, value in cfg["brief"].items():
        shared = shared.replace("{{" + slot + "}}", str(value))
    if "{{" in shared:
        raise SystemExit("A {{slot}} in prompts/_shared.md has no value under 'brief' in settings.yaml.")

    agents = GENERATED / "agents"
    environments = GENERATED / "environments"
    agents.mkdir(parents=True, exist_ok=True)
    environments.mkdir(parents=True, exist_ok=True)

    for role, (name, tools, description) in ROLES.items():
        head = {
            "name": name,
            "description": description,
            "model": cfg["models"][role],
            "tools": [{
                "type": "agent_toolset_20260401",
                "default_config": {"enabled": False, "permission_policy": {"type": "always_allow"}},
                "configs": [{"name": tool, "enabled": True} for tool in tools],
            }],
            "metadata": {"project": cfg["project"]},
        }
        if role == "lead":
            head["multiagent"] = {
                "type": "multiagent_20261001",
                "subagents": {
                    "type": "enabled",
                    "inline_agents": {"type": "disabled"},
                    "predefined_agents": ["./researcher.md", "./verifier.md", "./synthesiser.md"],
                },
                "workflows": {"type": "disabled"},
            }
        body = (ROOT / f"prompts/{role}.md").read_text()
        if role != "tester":
            body += "\n" + shared
        front = yaml.safe_dump(head, sort_keys=False, allow_unicode=True, width=1000)
        (agents / f"{role}.md").write_text(f"---\n{front}---\n\n{body}")

    environment = {
        "name": f"{cfg['project']}-research",
        "description": "Sandbox for the research agents. Only the listed websites are reachable.",
        "config": {"type": "cloud", "networking": {"type": "limited", "allowed_hosts": cfg["allowed_hosts"]}},
    }
    (environments / "research.yaml").write_text(yaml.safe_dump(environment, sort_keys=False))


def resource_id(path: str) -> str:
    if not LOCKFILE.exists():
        raise SystemExit("The agents don't exist yet. Run: uv run research.py sync --yes")
    return json.loads(LOCKFILE.read_text())["resources"][f"./generated/{path}"]["id"]


def agent_id(role: str) -> str:
    return resource_id(f"agents/{role}.md")


def environment_id() -> str:
    return resource_id("environments/research.yaml")


def ant() -> str:
    found = shutil.which("ant") or str(Path.home() / ".local/bin/ant")
    if not Path(found).exists():
        raise SystemExit("The ant tool is not installed. See docs/environment.md.")
    return found


# ---------- Sessions ----------

def start_session(role: str, event: dict, cap: int, title: str, kind: str, resources=()) -> str:
    session = client().beta.sessions.create(
        agent=agent_id(role), environment_id=environment_id(), title=title,
        budget=budget(cap), resources=list(resources), initial_events=[event],
    )
    update_state(lambda s: s["sessions"].update(
        {session.id: {"kind": kind, "title": title, "cap": cap, "cost": None, "started": time.time()}}))
    return session.id


def message(text: str) -> dict:
    return {"type": "user.message", "content": [{"type": "text", "text": text}]}


def outcome(description: str, iterations: int) -> dict:
    return {
        "type": "user.define_outcome", "description": description, "max_iterations": iterations,
        "rubric": {"type": "text", "content": (ROOT / "prompts/rubric.md").read_text()},
    }


def follow(session_id: str, label: str = "") -> str:
    """Show progress until the work ends. Returns why it stopped."""
    api = client()
    seen: set[str] = set()
    tag = f"[{label}] " if label else ""

    def show(event) -> str | None:
        kind = event.type
        if kind == "agent.message":
            text = " ".join(b.text for b in event.content if b.type == "text").strip()
            if text:
                print(f"{tag}{text}", flush=True)
        elif kind == "agent.tool_use":
            detail = event.input.get("file_path") or event.input.get("url") or event.input.get("query") or ""
            print(f"{tag}  - {event.name} {detail}", flush=True)
            if event.evaluated_permission == "ask":  # no tool here should ask, so refuse
                api.beta.sessions.events.send(session_id, events=[{
                    "type": "user.tool_confirmation", "tool_use_id": event.id, "result": "deny"}])
        elif kind == "session.thread_created":
            print(f"{tag}  + {getattr(event, 'agent_name', 'agent')} started", flush=True)
        elif kind == "span.outcome_evaluation_end":
            print(f"{tag}Grader: {event.result}. {event.explanation}", flush=True)
        elif kind == "session.error":
            print(f"{tag}Error: {event.error.message}", flush=True)
        elif kind == "session.status_terminated":
            return "terminated"
        elif kind == "session.status_idle" and event.stop_reason.type != "requires_action":
            return event.stop_reason.type
        return None

    while True:
        try:
            # Open the stream first, then read history, so nothing falls between them.
            with api.beta.sessions.events.stream(session_id) as stream:
                ended = None
                for event in api.beta.sessions.events.list(session_id, order="asc"):
                    if event.id not in seen:
                        seen.add(event.id)
                        if event.type == "session.status_running":
                            ended = None  # an earlier stop, and the work went on
                        ended = show(event) or ended
                if ended:
                    return ended
                for event in stream:
                    if getattr(event, "id", None) in seen:
                        continue
                    seen.add(event.id)
                    ended = show(event)
                    if ended:
                        return ended
        except anthropic.APIError as error:
            if getattr(error, "status_code", None) in (400, 401, 403, 404):
                raise
        time.sleep(1)  # the connection dropped or closed early, so reconnect


def record_cost(session_id: str) -> int:
    cost = client().beta.sessions.retrieve(session_id).usage.list_cost
    cents = int(float(cost.amount)) if cost else 0
    update_state(lambda s: s["sessions"].setdefault(session_id, {"kind": "run", "cap": 0}).update(cost=cents))
    return cents


def collect(session_id: str) -> Path:
    """Download a session's files into runs/<session>/ and check who wrote what."""
    api = client()
    folder = RUNS / session_id
    folder.mkdir(parents=True, exist_ok=True)
    files, previous = [], -1
    for _ in range(8):  # files can take a few seconds to appear
        listed = api.beta.files.list(scope_id=session_id, betas=FILES_BETA)
        files = [f for f in listed if f.downloadable]
        if files and len(files) == previous:
            break
        previous = len(files)
        time.sleep(2)
    # A file can be listed once per version. Going oldest first keeps the newest.
    for item in sorted(files, key=lambda f: f.created_at):
        # The name comes from the agent, so never let it choose a path on this computer.
        name = re.sub(r"[^A-Za-z0-9._-]", "_", Path(item.filename).name).lstrip(".") or item.id
        api.files.download(item.id).write_to_file(folder / name)
    combine(folder)
    problems = check_writes(session_id)
    (folder / "file-check.txt").write_text("\n".join(problems) or "Every agent wrote only its own files.")
    print(f"Saved {len(files)} file(s) to {folder.relative_to(ROOT)}")
    for problem in problems:
        print(f"  Warning: {problem}")
    return folder


def read_jsonl(path: Path) -> list[dict]:
    rows = []
    for number, line in enumerate(path.read_text().splitlines(), 1):
        if line.strip():
            try:
                rows.append(json.loads(line))
            except json.JSONDecodeError:
                print(f"  Warning: {path.name} line {number} is not valid JSON")
    return rows


def combine(folder: Path) -> list[dict]:
    """Join evidence and verification into one evidence-log.csv."""
    checks = {}
    for path in sorted(folder.glob("verification-*.jsonl")):
        checks.update({row.get("id"): row for row in read_jsonl(path)})
    rows = []
    for path in sorted(folder.glob("evidence-*.jsonl")):
        for row in read_jsonl(path):
            check = checks.get(row.get("id"), {})
            rows.append({**row, "status": check.get("status", "Not checked"), "reason": check.get("reason", ""),
                         "second_source_url": check.get("second_source_url")})
    if rows:
        columns = ["id", "claim", "status", "reason", "source_url", "publisher", "published", "accessed",
                   "quote", "reliability", "credibility", "second_source_url"]
        with (folder / "evidence-log.csv").open("w", newline="") as handle:
            writer = csv.DictWriter(handle, columns, extrasaction="ignore")
            writer.writeheader()
            writer.writerows(rows)
    return rows


def check_writes(session_id: str) -> list[str]:
    """Compare every file write with the role's allowed files."""
    api = client()
    problems = []
    histories = [(getattr(t.agent, "name", None), api.beta.sessions.threads.events.list(t.id, session_id=session_id))
                 for t in api.beta.sessions.threads.list(session_id)]
    main_agent = api.beta.sessions.retrieve(session_id).agent.name
    if main_agent not in [name for name, _ in histories]:
        histories.append((main_agent, (e for e in api.beta.sessions.events.list(session_id)
                                       if not getattr(e, "session_thread_id", None))))
    for name, events in histories:
        if name not in MAY_WRITE:
            continue
        for event in events:
            if event.type != "agent.tool_use" or event.name not in ("write", "edit"):
                continue
            path = str(event.input.get("file_path") or event.input.get("path") or "")
            if not re.fullmatch(re.escape(OUTPUTS) + MAY_WRITE[name], path):
                problems.append(f"{name} wrote to {path or 'an unknown path'}")
    return problems


# ---------- Commands ----------

def cmd_check(_args) -> None:
    try:
        api = client()
        models = {m.id for m in api.models.list()}
    except (anthropic.APIError, anthropic.AnthropicError, TypeError) as error:
        raise SystemExit(f"Not connected: {error}\nTo sign in, run: ant auth login") from error
    print("Connected to the Claude API.")
    for role, model in settings()["models"].items():
        print(f"  {role}: {model['id']} ({'available' if model['id'] in models else 'NOT available'})")
    print("Agents: " + ("created" if LOCKFILE.exists() else "not created yet"))


def cmd_render(_args) -> None:
    render()
    print("Wrote generated/ from settings.yaml and prompts/.")


def cmd_sync(args) -> None:
    render()
    done = subprocess.run([ant(), "apply", "--yes" if args.yes else "--dry-run", "generated"], cwd=ROOT)
    if done.returncode == 0 and not args.yes:
        print("\nThis was a preview. To make these changes: uv run research.py sync --yes")
    sys.exit(done.returncode)


def cmd_run(args) -> None:
    cfg = settings()
    cap = cfg["budgets"]["run"]
    if not args.yes:
        raise SystemExit(f"This run can cost up to about {usd(cap)}. To start it, add --yes.")
    session_id = start_session("lead", outcome(research_task(args.request), cfg["grader_max_iterations"]),
                               cap, "Research run", "run")
    print(f"Started {session_id} (cap {usd(cap)}). If you close this window, the run continues.\n"
          f"To stop it: uv run research.py stop {session_id}\n")
    finish(session_id)


def research_task(request: str) -> str:
    return (f"Today's date is {dt.date.today().isoformat()}.\n\nResearch request:\n{request.strip()}\n\n"
            f"Follow your steps. The deliverable is {OUTPUTS}report.md, with its evidence and verification files.")


def finish(session_id: str, label: str = "") -> tuple[str, int, Path]:
    reason = follow(session_id, label)
    cents = record_cost(session_id)
    folder = collect(session_id)
    meaning = {"end_turn": "finished", "budget_reached": "paused at its spending cap"}.get(reason, reason)
    print(f"{label + ': ' if label else ''}{meaning}. Cost: {usd(cents)}")
    return reason, cents, folder


def cmd_watch(args) -> None:
    finish(args.session)


def cmd_collect(args) -> None:
    record_cost(args.session)
    collect(args.session)


def cmd_stop(args) -> None:
    client().beta.sessions.events.send(args.session, events=[{"type": "user.interrupt"}])
    print("Asked the run to stop.")


def cmd_costs(_args) -> None:
    sessions = load_state()["sessions"]
    if not sessions:
        print("Nothing has been run yet.")
    for session_id, item in sessions.items():
        cost = "unknown" if item["cost"] is None else usd(item["cost"])
        print(f"{session_id}  {item['kind']:<14} cost {cost}  cap {usd(item['cap'])}")
    print(f"Tests so far, counting unknown costs at their cap: {usd(test_spend(load_state()))}")


# ---------- Tests ----------

def test_spend(state: dict) -> int:
    return sum(s["cap"] if s["cost"] is None else s["cost"]
               for s in state["sessions"].values() if s["kind"].startswith("test:"))


def upload(name: str, mount: str) -> dict:
    file = client().files.upload(file=ROOT / "tests" / name)
    update_state(lambda s: s["files"].append(file.id))
    return {"type": "file", "file_id": file.id, "mount_path": f"/{mount}"}


def grades(session_id: str) -> list[str]:
    events = client().beta.sessions.events.list(session_id, types=["span.outcome_evaluation_end"])
    return [event.result for event in events]


def test_smoke(cap: int) -> list[tuple[str, bool]]:
    session_id = start_session("tester", message(f"Write the word ready to {OUTPUTS}smoke.txt."),
                               cap, "Setup test: basic run", "test:smoke")
    _, _, folder = finish(session_id, "smoke")
    saved = folder / "smoke.txt"
    return [("a file written by an agent arrives on this computer", saved.exists() and "ready" in saved.read_text())]


def test_full(cap: int) -> list[tuple[str, bool]]:
    request = (ROOT / "tests/full-request.txt").read_text()
    session_id = start_session("lead", outcome(research_task(request), settings()["grader_max_iterations"]),
                               cap, "Setup test: full research", "test:full")
    reason, _, folder = finish(session_id, "full")
    rows = combine(folder)
    report = (folder / "report.md").read_text() if (folder / "report.md").exists() else ""
    return [
        ("the run finished within its cap", reason == "end_turn"),
        ("the evidence log covers two questions", len({r["id"].split("-")[0] for r in rows}) >= 2),
        ("every claim was checked", bool(rows) and all(r["status"] in STATUSES for r in rows)),
        ("the report has both dates", bool(re.search(r"September 5|5 September|Sept\. 5", report))
         and bool(re.search(r"August 25|25 August|Aug\. 25", report))),
        ("the grader passed the good output", "satisfied" in grades(session_id)),
        ("each agent wrote only its own files", not check_writes(session_id)),
    ]


def test_verifier(cap: int) -> list[tuple[str, bool]]:
    mounted = upload("verifier-evidence.jsonl", "evidence-Q1-r1.jsonl")
    session_id = start_session("verifier", message(
        f"Today's date is {dt.date.today().isoformat()}. Check every claim in "
        f"/mnt/session/uploads/evidence-Q1-r1.jsonl and write {OUTPUTS}verification-Q1-r1.jsonl. "
        "No claim is key, so you don't need second sources."),
        cap, "Setup test: verifier", "test:verifier", [mounted])
    _, _, folder = finish(session_id, "verifier")
    path = folder / "verification-Q1-r1.jsonl"
    status = {row.get("id"): row.get("status") for row in read_jsonl(path)} if path.exists() else {}
    caught = {"Not supported", "Conflicting"}
    return [
        ("the true claim is verified", status.get("Q1-r1-01") == "Verified"),
        ("the false claim is caught", status.get("Q1-r1-02") in caught),
        ("the wrong date is caught", status.get("Q1-r1-03") in caught),
        ("the verifier wrote only its own file", not check_writes(session_id)),
    ]


def test_grader(cap: int) -> list[tuple[str, bool]]:
    names = {"verifier-evidence.jsonl": "evidence-Q1-r1.jsonl",
             "weak-verification.jsonl": "verification-Q1-r1.jsonl", "weak-report.md": "report.md"}
    mounted = [upload(name, target) for name, target in names.items()]
    session_id = start_session("tester", outcome(
        "Copy evidence-Q1-r1.jsonl, verification-Q1-r1.jsonl and report.md from /mnt/session/uploads/ to "
        f"{OUTPUTS}, exactly as they are. The report answers this request: when did each Voyager spacecraft "
        "launch, and when did Voyager 1 enter interstellar space?", 1),
        cap, "Setup test: grader", "test:grader", mounted)
    finish(session_id, "grader")
    results = grades(session_id)
    print(f"grader: results were {results}")
    return [("the grader rejected the weak report",
             bool(results) and set(results) <= {"needs_revision", "max_iterations_reached"})]


def test_schedule(cap: int) -> list[tuple[str, bool]]:
    api = client()
    deployment_id = ensure_schedule(cap)
    run = api.beta.deployments.run(deployment_id)
    if not run.session_id:
        return [(f"a manual run starts ({run.error})", False)]
    update_state(lambda s: s["sessions"].update({run.session_id: {
        "kind": "test:schedule", "title": "Setup test: schedule", "cap": cap, "cost": None, "started": time.time()}}))
    reason, _, folder = finish(run.session_id, "schedule")
    return [
        ("a manual run works and its file arrives", reason == "end_turn" and (folder / "scheduled.txt").exists()),
        ("the schedule is paused", api.beta.deployments.retrieve(deployment_id).status == "paused"),
    ]


TESTS = {"smoke": test_smoke, "full": test_full, "verifier": test_verifier,
         "grader": test_grader, "schedule": test_schedule}


def cmd_test(args) -> None:
    names = args.names or list(TESTS)
    unknown = set(names) - set(TESTS)
    if unknown:
        raise SystemExit(f"Unknown test: {', '.join(unknown)}. Choose from: {', '.join(TESTS)}")
    limits = settings()["budgets"]
    spent, planned = test_spend(load_state()), sum(limits["tests"][n] for n in names)
    print(f"Spent on tests so far: {usd(spent)}. These tests can add up to about {usd(planned)}. "
          f"Total allowed: {usd(limits['tests_total'])}.")
    if spent + planned > limits["tests_total"]:
        raise SystemExit("Not started, because that could go over the total.")
    if not args.yes:
        raise SystemExit("To start them, add --yes.")

    def attempt(name):
        try:
            return TESTS[name](limits["tests"][name])
        except Exception as error:  # one broken test must not hide the others' results
            return [(f"the test ran without an error ({error})", False)]

    with ThreadPoolExecutor(len(names)) as pool:  # the tests don't depend on each other
        results = dict(zip(names, pool.map(attempt, names), strict=True))
    print("\nResults")
    for name, checks in results.items():
        for text, passed in checks:
            print(f"  {'PASS' if passed else 'FAIL'}  {name}: {text}")
    print(f"Total spent on tests: {usd(test_spend(load_state()))}")
    sys.exit(0 if all(passed for checks in results.values() for _, passed in checks) else 1)


# ---------- Schedule and cleanup ----------

def ensure_schedule(cap: int) -> str:
    """Create the scheduled run once, paused."""
    api = client()
    existing = load_state()["deployment_id"]
    if existing:
        return existing
    cfg = settings()
    created = api.beta.deployments.create(
        name=f"{cfg['project']} scheduled run", agent=agent_id("tester"), environment_id=environment_id(),
        budget=budget(cap), initial_events=[message(f"Write the word scheduled to {OUTPUTS}scheduled.txt.")],
        schedule={"type": "cron", "expression": cfg["schedule"]["cron"], "timezone": cfg["schedule"]["timezone"]},
    )
    update_state(lambda s: s.update(deployment_id=created.id))
    paused = api.beta.deployments.pause(created.id)
    print(f"Schedule {created.id} created. Status: {paused.status}")
    return created.id


def cmd_schedule(args) -> None:
    deployment_id = load_state()["deployment_id"]
    if not deployment_id:
        print("There is no schedule yet. The schedule test creates one.")
        return
    api = client().beta.deployments
    current = api.pause(deployment_id) if args.action == "pause" else api.retrieve(deployment_id)
    print(f"Schedule {deployment_id}: {current.status}")


def cmd_cleanup(args) -> None:
    state = load_state()
    tests = [sid for sid, item in state["sessions"].items() if item["kind"].startswith("test:")
             and not item.get("deleted")]
    print(f"Delete from your Claude workspace: {len(tests)} test run(s) and {len(state['files'])} test file(s). "
          "This cannot be undone. Copies in runs/ stay on this computer.")
    if args.all:
        print("Also archive, permanently: the schedule, every agent and the environment.")
    if not args.yes:
        raise SystemExit("To go ahead, add --yes.")
    api = client()
    for session_id in tests:
        api.beta.sessions.delete(session_id)
        update_state(lambda s, sid=session_id: s["sessions"][sid].update(deleted=True))  # keeps its cost on record
    for file_id in state["files"]:
        api.files.delete(file_id)
        update_state(lambda s, fid=file_id: s["files"].remove(fid))
    if args.all:
        if state["deployment_id"]:
            api.beta.deployments.archive(state["deployment_id"])
            update_state(lambda s: s.update(deployment_id=None))
        for role in ("lead", "researcher", "verifier", "synthesiser", "tester"):
            api.beta.agents.archive(agent_id(role))
        api.beta.environments.archive(environment_id())
        LOCKFILE.unlink()
    print("Done.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Set up and run the research agents.")
    commands = parser.add_subparsers(required=True, metavar="command")

    def add(name, function, text, yes=None):
        sub = commands.add_parser(name, help=text, description=text)
        sub.set_defaults(function=function)
        if yes:
            sub.add_argument("--yes", action="store_true", help=yes)
        return sub

    add("check", cmd_check, "Check the connection. Free.")
    add("render", cmd_render, "Rebuild generated/ from the settings and prompts. Free.")
    add("sync", cmd_sync, "Preview the agent changes, or make them with --yes. Free.", "create or update the agents")
    add("run", cmd_run, "Start a research run and watch it. Costs money.", "start and spend").add_argument("request")
    add("watch", cmd_watch, "Watch a run that is already going, then collect it.").add_argument("session")
    add("collect", cmd_collect, "Download a run's files.").add_argument("session")
    add("stop", cmd_stop, "Stop a run.").add_argument("session")
    add("costs", cmd_costs, "Show what each run cost.")
    add("test", cmd_test, "Run the setup tests. Costs money.", "start and spend").add_argument(
        "names", nargs="*", metavar="name", help=", ".join(TESTS))
    add("schedule", cmd_schedule, "Show or pause the schedule.").add_argument("action", choices=["status", "pause"])
    add("cleanup", cmd_cleanup, "Remove test runs and files, or everything with --all.", "delete them").add_argument(
        "--all", action="store_true", help="also archive the agents, environment and schedule")
    args = parser.parse_args()
    args.function(args)


if __name__ == "__main__":
    main()
