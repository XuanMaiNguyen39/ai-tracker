"""Stop secrets and confidential names from being committed.

  python3 scripts/scan.py            scan every tracked file
  python3 scripts/scan.py --staged   scan what is about to be committed (the Git hook runs this)

Confidential names live in .confidential-names, one per line. That file is never
committed, because a list of confidential names is itself confidential.
Only the file, line and kind of problem are printed, never the match itself.
"""

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NAMES = ROOT / ".confidential-names"

SECRETS = {
    "Claude key or token": r"sk-ant-[A-Za-z0-9_-]{16,}",
    "GitHub token": r"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})",
    "Vercel token": r"\bvc[a-z]_[A-Za-z0-9]{20,}",
    "Resend key": r"\bre_[A-Za-z0-9]{6,}_[A-Za-z0-9]{12,}",
    "AWS access key": r"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b",
    "private key": r"-----BEGIN [A-Z ]*PRIVATE KEY-----",
    "database address with a password": r"\bpostgres(?:ql)?://[^\s:/@]+:[^\s@]+@",
    "secret written into a file": r"(?i)(?:secret|password|passwd|api_?key|token)[\"']?\s*[:=]\s*[\"'][A-Za-z0-9+/_=-]{20,}[\"']",
    "personal email address": r"(?i)\b[a-z0-9._%+-]+@(?:gmail|outlook|hotmail|icloud|yahoo|proton)\.[a-z.]{2,}",
}
FORBIDDEN_FILES = re.compile(r"(?:^|/)(?:\.env(?!\.example$)[^/]*|\.confidential-names|[^/]+\.(?:pem|key))$")


def git(*args: str) -> bytes:
    return subprocess.run(["git", "-C", str(ROOT), *args], check=True, capture_output=True).stdout


def find(path: str, text: str, names: list[str]) -> list[str]:
    """Problems in one file, described without repeating the secret."""
    problems = [f"{path}: this kind of file must never be committed"] if FORBIDDEN_FILES.search(path) else []
    checks = {kind: re.compile(pattern) for kind, pattern in SECRETS.items()}
    if names:
        joined = "|".join(re.escape(name) for name in names)
        checks["confidential name"] = re.compile(rf"(?i)(?<!\w)(?:{joined})(?!\w)")
    for number, line in enumerate(text.splitlines(), 1):
        problems += [f"{path}:{number}: {kind}" for kind, pattern in checks.items() if pattern.search(line)]
    if names and checks["confidential name"].search(path):
        problems.append(f"{path}: confidential name in the file name")
    return problems


def main() -> int:
    staged = "--staged" in sys.argv[1:]
    listing = git("diff", "--cached", "--name-only", "--diff-filter=d", "-z") if staged else git("ls-files", "-z")
    paths = [p for p in listing.decode().split("\0") if p]
    names = [n.strip() for n in NAMES.read_text().splitlines()] if NAMES.exists() else []
    names = [n for n in names if n and not n.startswith("#")]

    problems = []
    for path in paths:
        # Read Git's copy, not the working copy: that is what would be committed.
        problems += find(path, git("show", f":{path}").decode("utf-8", "replace"), names)
    for problem in problems:
        print(problem)
    print(f"Scanned {len(paths)} files: {len(problems)} problem(s).")
    if not names:
        print("Note: .confidential-names is missing or empty, so no confidential names were checked.")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
