"""Fails when App.jsx has a route, or a component a sheet/dialog title, the atlas registry doesn't cover.
Run: pytest tools/ui_atlas"""
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from screens import SCREENS  # noqa: E402

SRC = pathlib.Path(__file__).resolve().parents[2] / "frontend" / "src"
APP = SRC / "App.jsx"
TITLE = re.compile(r"<(SheetTitle|DialogTitle|AlertDialogTitle)\b[^>]*>(.*?)</\1>", re.S)
CONFIRM_TITLE = re.compile(r"<ConfirmSheet\b[^>]*?\btitle=(?:\"([^\"]+)\"|\{`([^`]+)`\})", re.S)
# Titles that need no state of their own (say why).
SKIP_TITLES = {
    "exercise history",  # fallback when the exercise has no name; "Logger - exercise history sheet" shows the named one
}


def app_routes():
    paths = set(re.findall(r'path="([^"]+)"', APP.read_text()))
    return {p if p.startswith("/") else "/" + p for p in paths if p != "*"}


def test_every_route_has_a_screen():
    missing = app_routes() - {s["route"] for s in SCREENS}
    assert not missing, f"routes without an atlas screen (add them to screens.py): {sorted(missing)}"


def test_names_unique():
    names = [s["name"] for s in SCREENS]
    assert len(names) == len(set(names))


def title_literals():
    """Literal title texts: plain text plus "quoted" strings in {...}; template literals and {vars} are dynamic."""
    found = {}
    for f in (SRC / "components").rglob("*.jsx"):
        if "__tests__" in f.parts or f.parent.name == "ui":
            continue
        for _, body in TITLE.findall(f.read_text()):
            body = re.sub(r"`[^`]*`", "", body)
            texts = re.findall(r'"([^"]+)"', " ".join(re.findall(r"\{[^}]*\}", body)))
            texts.append(re.sub(r"\{[^}]*\}", " ", body))
            for text in texts:
                text = " ".join(text.split())
                if text:
                    found.setdefault(text.lower(), f.name)
        for plain, tmpl in CONFIRM_TITLE.findall(f.read_text()):
            text = " ".join((plain or re.sub(r"\$\{[^}]*\}", " ", tmpl)).split())
            if plain and text:  # template titles are dynamic; their states are checked by name
                found.setdefault(text.lower(), f.name)
    return found


def covered(title):
    for s in SCREENS:
        expects = s.get("expect", "")
        for one in [expects] if isinstance(expects, str) else expects:
            expect = one.rpartition(":")[2]
            if expect and expect != "." and re.search(expect, title, re.I):
                return True
    return False


def test_every_sheet_and_dialog_title_has_a_state():
    titles = title_literals()
    assert "profile" in titles  # the extractor still finds titles
    missing = {t: f for t, f in titles.items() if t not in SKIP_TITLES and not covered(t)}
    assert not missing, f"sheet/dialog titles without an atlas state (add one with an expect): {missing}"


def test_overlay_states_have_an_expect():
    words = ("sheet", "dialog", "menu", "confirm", "picker")
    lacking = [s["name"] for s in SCREENS if any(w in s["name"].lower() for w in words) and not s.get("expect")]
    assert not lacking, f"overlay states without an expect: {lacking}"
