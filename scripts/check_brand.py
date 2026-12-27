"""Fail if the single-"s" misspelling of the brand appears in a tracked or new file."""

import subprocess
import sys
from pathlib import Path

WRONG = "ki" + "san"  # split so that this file does not match itself


def main() -> int:
    root = Path(__file__).resolve().parents[1]
    names = subprocess.run(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
        cwd=root,
        capture_output=True,
        check=True,
    ).stdout.decode("utf-8")
    problems = []
    for name in filter(None, names.split("\0")):
        path = root / name
        if WRONG in name.lower():
            problems.append(f"{name}: file name")
        if path.suffix == ".pdf" or not path.is_file():
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        for number, line in enumerate(text.splitlines(), start=1):
            if WRONG in line.lower():
                problems.append(f"{name}:{number}")
    if problems:
        print("Brand must be spelled 'Kissan Connect' (double s):", *problems, sep="\n  ")
        return 1
    print("Brand spelling OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
