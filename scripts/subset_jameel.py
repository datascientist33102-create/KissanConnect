"""Build the trimmed Jameel Noori Nastaleeq that the site sends to readers without the full font.

The full font is about 13.8 MB. This keeps only the Urdu letters, marks and joins the site's
own text actually uses, plus every base letter in its isolated, initial, medial and final shape,
so the common words of user-typed text (names, districts) still join correctly. The result is
about 250 KB. Noto Nastaliq Urdu stays in the CSS stack to catch any rare join left out here.

Why a subset and not the whole font: see docs/DECISIONS.md row 87. The font is hosted at the
project owner's decision; its embedded licence ("Free Of Charge For Urdu Lovers") does not
clearly permit it.

Needs the Jameel Noori Nastaleeq .ttf on this machine, plus `fonttools`, `brotli` and
`uharfbuzz`. Run from the repository root:

    python scripts/subset_jameel.py [path-to-Jameel-Noori-Nastaleeq.ttf]

With no path it looks in the Windows per-user fonts folder. It writes
frontend/src/styles/fonts/jameel-noori-urdu.woff2.
"""

from __future__ import annotations

import os
import re
import sys
from collections import Counter
from pathlib import Path

import uharfbuzz as hb
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "frontend/src/styles/fonts/jameel-noori-urdu.woff2"
# Where the site's Urdu strings live: UI translations, district names, pest and scheme data.
SOURCES = ("frontend/src", "backend/app", "backend/alembic", "backend/data")
TEXT_SUFFIXES = (".json", ".ts", ".tsx", ".py", ".csv", ".html", ".geojson", ".md", ".txt")
URDU = re.compile(r"[\u0600-\u06ff\u200c\u200d]+")


def default_font() -> Path:
    local = os.environ.get("LOCALAPPDATA", "")
    return Path(local) / "Microsoft/Windows/Fonts/Jameel Noori Nastaleeq.ttf"


def site_words() -> Counter[str]:
    words: Counter[str] = Counter()
    for base in SOURCES:
        for folder, dirs, files in os.walk(ROOT / base):
            dirs[:] = [d for d in dirs if d not in ("node_modules", "__pycache__")]
            for name in files:
                if name.endswith(TEXT_SUFFIXES):
                    text = (Path(folder) / name).read_text(encoding="utf-8", errors="ignore")
                    words.update(URDU.findall(text))
    return words


def needed_glyphs(font_path: Path) -> set[int]:
    """Shape every site word, plus each letter joined to a neighbour, and keep the glyphs used."""
    shaper = hb.Font(hb.Face(hb.Blob.from_file_path(str(font_path))))

    def shape(text: str) -> list[int]:
        buffer = hb.Buffer()
        buffer.add_str(text)
        buffer.guess_segment_properties()
        hb.shape(shaper, buffer)
        return [info.codepoint for info in buffer.glyph_infos]

    keep: set[int] = set()
    for word in site_words():
        keep.update(shape(word))
    for code in range(0x620, 0x6D6):  # every Arabic/Urdu base letter, in each joining form
        letter = chr(code)
        for form in (letter, "ب" + letter, letter + "ب", "ب" + letter + "ب"):
            keep.update(shape(form))
    return keep


def main() -> None:
    font_path = Path(sys.argv[1]) if len(sys.argv) > 1 else default_font()
    if not font_path.exists():
        raise SystemExit(f"Jameel Noori Nastaleeq not found at {font_path}")
    keep = needed_glyphs(font_path)
    order = TTFont(str(font_path)).getGlyphOrder()

    options = subset.Options()
    options.layout_features = ["*"]  # keep all shaping features for correct Nastaleeq joins
    options.layout_closure = False
    options.flavor = "woff2"
    options.hinting = False
    options.glyph_names = False
    options.notdef_outline = True
    options.name_IDs = ["*"]

    font = TTFont(str(font_path))
    subsetter = subset.Subsetter(options)
    subsetter.populate(
        unicodes=[*range(0x600, 0x700), 0x20, 0x200C, 0x200D, 0x200E, 0x200F],
        glyphs=[order[index] for index in keep],
    )
    subsetter.subset(font)
    font.flavor = "woff2"
    OUT.parent.mkdir(parents=True, exist_ok=True)
    font.save(str(OUT))
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size // 1024} KB, {len(keep)} glyphs)")


if __name__ == "__main__":
    main()
