"""Take a new Firebase key into .env and copy the sign-in settings for the host.

    .venv\\Scripts\\python.exe scripts\\host\\signin_settings.py [key.json]

Without a file name it takes the newest Firebase key in the Downloads folder. The seven lines go
to the clipboard, for "Add from .env" in Render. It never prints a value.
"""

import json
import re
import subprocess
import sys
from pathlib import Path

ENV_FILE = Path(__file__).resolve().parents[2] / ".env"
WEBSITE = [f"VITE_FIREBASE_{name}" for name in ("API_KEY", "AUTH_DOMAIN", "PROJECT_ID", "APP_ID")]
SERVER = {
    "FIREBASE_PROJECT_ID": "project_id",
    "FIREBASE_CLIENT_EMAIL": "client_email",
    "FIREBASE_PRIVATE_KEY": "private_key",
}


def read_key(path: Path) -> dict[str, str] | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict) or data.get("type") != "service_account":
        return None
    return data if all(data.get(field) for field in SERVER.values()) else None


def newest_key(folder: Path) -> Path | None:
    files = sorted(folder.glob("*.json"), key=lambda file: file.stat().st_mtime, reverse=True)
    return next((file for file in files if read_key(file)), None)


def value_of(text: str, name: str) -> str:
    found = re.search(rf"^{name}=(.*)$", text, re.MULTILINE)
    return found.group(1).strip().strip("\"'") if found else ""


def with_line(text: str, name: str, line: str) -> str:
    pattern = re.compile(rf"^{name}=.*$", re.MULTILINE)
    if pattern.search(text):
        return pattern.sub(lambda _: line, text, count=1)
    return f"{text.rstrip()}\n{line}\n"


def settings(text: str, key: dict[str, str]) -> tuple[str, str]:
    """The new content of .env, and the seven lines for the host."""
    missing = [name for name in WEBSITE if not value_of(text, name)]
    if missing:
        raise ValueError(f"Missing in .env: {', '.join(missing)}")
    if key["project_id"] != value_of(text, "VITE_FIREBASE_PROJECT_ID"):
        raise ValueError("This key belongs to another Firebase project than the website.")
    if key["private_key"].replace("\n", "\\n") == value_of(text, "FIREBASE_PRIVATE_KEY"):
        raise ValueError("This is the old key. Generate a new one in Firebase first.")
    lines = [f"{name}={value_of(text, name)}" for name in WEBSITE]
    for name, field in SERVER.items():
        value = key[field].replace("\n", "\\n")
        line = f'{name}="{value}"' if field == "private_key" else f"{name}={value}"
        text = with_line(text, name, line)
        lines.append(line)
    return text, "\n".join(lines) + "\n"


def main() -> None:
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else newest_key(Path.home() / "Downloads")
    key = read_key(path) if path else None
    if path is None or key is None:
        sys.exit("No Firebase key file found. Generate one in Firebase, then run this again.")
    try:
        text, lines = settings(ENV_FILE.read_text(encoding="utf-8"), key)
    except ValueError as error:
        sys.exit(str(error))
    ENV_FILE.write_text(text, encoding="utf-8")
    subprocess.run(["clip.exe"], input=lines, text=True, encoding="ascii", check=True)
    print(f"Took the key from {path.name} into .env. The seven settings are on the clipboard.")
    print("Paste them in Render, then delete the key file and the old key in Google Cloud.")


if __name__ == "__main__":
    main()
