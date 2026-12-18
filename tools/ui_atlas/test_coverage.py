"""Fails when App.jsx has a route the atlas registry doesn't name. Run: pytest tools/ui_atlas"""
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from screens import SCREENS  # noqa: E402

APP = pathlib.Path(__file__).resolve().parents[2] / "frontend" / "src" / "App.jsx"


def app_routes():
    paths = set(re.findall(r'path="([^"]+)"', APP.read_text()))
    return {p if p.startswith("/") else "/" + p for p in paths if p != "*"}


def test_every_route_has_a_screen():
    missing = app_routes() - {s["route"] for s in SCREENS}
    assert not missing, f"routes without an atlas screen (add them to screens.py): {sorted(missing)}"


def test_names_unique():
    names = [s["name"] for s in SCREENS]
    assert len(names) == len(set(names))
