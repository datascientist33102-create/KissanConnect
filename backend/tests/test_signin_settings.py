import importlib.util
import json
import os
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "host" / "signin_settings.py"
spec = importlib.util.spec_from_file_location("signin_settings", SCRIPT)
assert spec and spec.loader
script = importlib.util.module_from_spec(spec)
spec.loader.exec_module(script)

ENV = """APP_ENV=development
VITE_FIREBASE_API_KEY=web
VITE_FIREBASE_AUTH_DOMAIN=farm.example
VITE_FIREBASE_PROJECT_ID=farm
VITE_FIREBASE_APP_ID="1:2"
FIREBASE_PROJECT_ID=farm
FIREBASE_CLIENT_EMAIL=old@farm.example
FIREBASE_PRIVATE_KEY="old\\nkey\\n"
LAST=1
"""


def key(**changes: str) -> dict[str, str]:
    return {
        "type": "service_account",
        "project_id": "farm",
        "client_email": "new@farm.example",
        "private_key": "new\nkey\n",
        **changes,
    }


def test_new_key_replaces_the_old_one_and_nothing_else() -> None:
    text, lines = script.settings(ENV, key())
    assert 'FIREBASE_PRIVATE_KEY="new\\nkey\\n"' in text
    assert "old" not in text
    assert text.startswith("APP_ENV=development\n") and text.endswith("LAST=1\n")
    assert text.count("\n") == ENV.count("\n")
    assert [line.split("=")[0] for line in lines.splitlines()] == [*script.WEBSITE, *script.SERVER]
    assert "VITE_FIREBASE_APP_ID=1:2" in lines


@pytest.mark.parametrize(
    ("env", "changes", "message"),
    [
        (ENV, {"project_id": "other"}, "another Firebase project"),
        (ENV, {"private_key": "old\nkey\n"}, "old key"),
        ("APP_ENV=x\n", {}, "Missing in .env"),
    ],
)
def test_wrong_keys_are_refused(env: str, changes: dict[str, str], message: str) -> None:
    with pytest.raises(ValueError, match=message):
        script.settings(env, key(**changes))


def test_newest_firebase_key_is_found_among_other_files(tmp_path: Path) -> None:
    for age, (name, content) in enumerate(
        [("other.json", "[]"), ("new.json", json.dumps(key())), ("old.json", json.dumps(key()))]
    ):
        (tmp_path / name).write_text(content, encoding="utf-8")
        os.utime(tmp_path / name, (1_000_000 - age, 1_000_000 - age))
    assert script.newest_key(tmp_path) == tmp_path / "new.json"
