"""Commands for the research agents. Run `uv run research.py --help` for the list.

This file turns settings.yaml and prompts/ into agent files, and creates or updates the agents.
Starting work, checking answers and recording costs belong to the application (web/agents/).
"""

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

import anthropic
import yaml

ROOT = Path(__file__).resolve().parent
GENERATED = ROOT / "generated"
LOCKFILE = ROOT / "claude-lock.json"

# Each agent's name, its built-in tools and its job. Every agent also has its own submit tools, which only send
# a record to code that checks it. Only the Scout can search, and it has nothing else.
ROLES = {
    "sorter": ("Sorter", [], "Decides which titles are worth reading."),
    "extractor": ("Extractor", [], "Reads one document and records what it shows, with the exact passage."),
    "verifier": ("Verifier", [], "Checks matches, claims, report quality and publishers' terms."),
    "scorer": ("Scorer", [], "Gives one development a level on each of five questions."),
    "writer": ("Writer", [], "Writes the tracker's texts from checked evidence."),
    "scout": ("Scout", ["web_search"], "Searches for serious new reports. It cannot open a page."),
}
ALL_TOOLS = ["bash", "read", "write", "edit", "glob", "grep", "web_fetch", "web_search"]


def settings() -> dict:
    return yaml.safe_load((ROOT / "settings.yaml").read_text())


def toolset(allowed: list[str], never_search: list[str]) -> dict:
    """Every built-in tool is named and switched off, except the ones the role needs."""
    configs = []
    for tool in ALL_TOOLS:
        config = {"name": tool, "enabled": tool in allowed}
        if tool == "web_search" and config["enabled"]:
            config["blocked_domains"] = never_search
            config["permission_policy"] = {"type": "always_allow"}  # it handles nothing private
        configs.append(config)
    return {"type": "agent_toolset_20260401",
            "default_config": {"enabled": False, "permission_policy": {"type": "always_ask"}}, "configs": configs}  # a tool switched on by mistake waits for a person


def files() -> dict[str, str]:
    """Every generated file except tools.json, which `npm run agents:tools` makes from the record checks."""
    cfg = settings()
    if set(cfg["agents"]) != set(ROLES):
        raise SystemExit(f"settings.yaml must list exactly these agents: {', '.join(ROLES)}")
    if len(cfg["never_search"]) > 64:
        raise SystemExit("never_search can hold 64 sites at most.")
    submit = json.loads((GENERATED / "tools.json").read_text())
    shared = (ROOT / "prompts/_shared.md").read_text()
    made = {}
    for role, (name, tools, description) in ROLES.items():
        agent = cfg["agents"][role]
        head = {
            "name": name,
            "description": description,
            "model": {"id": agent["model"], "effort": agent["effort"]},
            "tools": [toolset(tools, cfg["never_search"]), *submit[role]],
            "metadata": {"project": cfg["project"]},
        }
        front = yaml.safe_dump(head, sort_keys=False, allow_unicode=True, width=1000)
        made[f"agents/{role}.md"] = f"---\n{front}---\n\n{(ROOT / f'prompts/{role}.md').read_text()}{shared}"

    def environment(name: str, description: str, networking: dict) -> str:
        return yaml.safe_dump({"name": f"{cfg['project']}-{name}", "description": description,
                               "config": {"type": "cloud", "networking": networking}}, sort_keys=False)

    made["environments/closed.yaml"] = environment(
        "closed", "For the five agents without internet. Nothing is reachable.",
        {"type": "limited", "allowed_hosts": [], "allow_package_managers": False, "allow_mcp_servers": False})
    made["environments/search.yaml"] = environment(
        "search", "For the Scout only. Open, because search needs it, and safe because its other tools are off.",
        {"type": "unrestricted"})
    made["agents.json"] = json.dumps({role: {"model": a["model"], "limit_cents": a["limit"], "test_cents": a["test"]}
                                      for role, a in cfg["agents"].items()}, indent=1) + "\n"
    made["outlook.json"] = json.dumps(cfg["outlook"], indent=1) + "\n"
    made["rating.json"] = json.dumps(cfg["rating"], indent=1, ensure_ascii=False) + "\n"
    return made


def render() -> None:
    for name, text in files().items():
        path = GENERATED / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)


def ant() -> str:
    found = shutil.which("ant") or str(Path.home() / ".local/bin/ant")
    if not Path(found).exists():
        raise SystemExit("The ant tool is not installed. See docs/environment.md.")
    return found


def cmd_check(_args) -> None:
    try:
        models = {m.id for m in anthropic.Anthropic(max_retries=5).models.list()}
    except (anthropic.APIError, anthropic.AnthropicError, TypeError) as error:
        raise SystemExit(f"Not connected: {error}\nTo sign in, run: ant auth login") from error
    print("Connected to the Claude API.")
    for role, agent in settings()["agents"].items():
        print(f"  {role}: {agent['model']} ({'available' if agent['model'] in models else 'NOT available'})")
    print("Agents: " + ("created" if LOCKFILE.exists() else "not created yet"))


def cmd_render(args) -> None:
    if args.check:
        stale = [n for n, text in files().items()
                 if not (GENERATED / n).exists() or (GENERATED / n).read_text() != text]
        if stale:
            raise SystemExit(f"Out of date: {', '.join(stale)}. Run: uv run research.py render")
        print("generated/ matches the settings and prompts.")
        return
    render()
    print("Wrote generated/ from settings.yaml and prompts/.")


def cmd_sync(args) -> None:
    render()
    done = subprocess.run([ant(), "apply", "--yes" if args.yes else "--dry-run",
                           "generated/agents", "generated/environments"], cwd=ROOT, check=False)
    if done.returncode == 0 and not args.yes:
        print("\nThis was a preview. To make these changes: uv run research.py sync --yes")
    sys.exit(done.returncode)


def main() -> None:
    parser = argparse.ArgumentParser(description="Set up the research agents.")
    commands = parser.add_subparsers(required=True, metavar="command")

    def add(name, function, text):
        sub = commands.add_parser(name, help=text, description=text)
        sub.set_defaults(function=function)
        return sub

    add("check", cmd_check, "Check the connection. Free.")
    add("render", cmd_render, "Rebuild generated/ from the settings and prompts. Free.").add_argument(
        "--check", action="store_true", help="only say whether it is up to date")
    add("sync", cmd_sync, "Preview the agent changes, or make them with --yes. Free.").add_argument(
        "--yes", action="store_true", help="create or update the agents")
    args = parser.parse_args()
    args.function(args)


if __name__ == "__main__":
    main()
