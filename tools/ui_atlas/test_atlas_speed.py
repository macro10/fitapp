"""State selection (--changed) and snapshot restore. Run: pytest tools/ui_atlas"""
import datetime
import pathlib
import subprocess
import sys

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import affected  # noqa: E402
import snapshot  # noqa: E402
from screens import SCREENS  # noqa: E402

C = "frontend/src/components/"


def names(changed, old=None):
    return affected.select(SCREENS, changed, old)


# The map: every state's route has entries, and they exist
def test_every_route_has_entries_that_exist():
    routes = {s["route"] for s in SCREENS}
    assert routes <= set(affected.ENTRIES), sorted(routes - set(affected.ENTRIES))
    for route, entries in affected.ENTRIES.items():
        for e in entries:
            assert (affected.ROOT / e).is_file(), f"{route}: {e} missing"


def test_entries_are_the_pages_app_jsx_imports():
    app = (affected.SRC / "App.jsx").read_text()
    for route, entries in affected.ENTRIES.items():
        assert pathlib.Path(entries[0]).stem in app, f"{route}: {entries[0]} not imported by App.jsx"


def test_every_page_component_file_is_reached_by_some_state():
    reached = set().union(*(fs for fs, _ in affected.state_files(SCREENS).values()))
    pages = {affected.rel(f) for f in (affected.SRC / "components").rglob("*Page.jsx") if "__tests__" not in f.parts}
    assert pages <= reached, sorted(pages - reached)


# Selection
def test_page_file_selects_only_its_route_states():
    picked = names([C + "BodyWeightPage.jsx"])
    assert picked and all(s["route"] == "/body-weight" for s in SCREENS if s["name"] in picked)
    assert set(picked) == {s["name"] for s in SCREENS if s["route"] == "/body-weight"}


def test_shared_component_selects_every_route_that_imports_it():
    picked = {s["route"] for s in SCREENS if s["name"] in names([C + "ui/top-bar.jsx"])}
    assert "/body-weight" in picked and len(picked) > 3
    assert len(picked) < len({s["route"] for s in SCREENS})


def test_tests_and_docs_select_nothing():
    assert names([C + "__tests__/Layout.test.jsx", "docs/adr/0006.md", ".scratch/x.md", "CLAUDE.md",
                  "backend/workouts/tests.py", "tools/ui_atlas/README.md"]) == []


def test_app_level_and_backend_and_atlas_code_select_all():
    every = [s["name"] for s in SCREENS]
    for f in ("frontend/src/App.jsx", "frontend/src/index.css", "frontend/package.json",
              "backend/workouts/views.py", "tools/ui_atlas/atlas.py", "tools/ui_atlas/seed.py"):
        assert names([f]) == every, f


def test_screens_change_selects_new_and_changed_states_only():
    old = [dict(s) for s in SCREENS[1:]]
    old[0] = {**old[0], "steps": [("wait", 1)]}
    assert names(["tools/ui_atlas/screens.py"], old) == [SCREENS[0]["name"], SCREENS[1]["name"]]


def test_state_files_glob_adds_states():
    screens = [dict(SCREENS[0], name="x", files=["frontend/src/components/recap/*"]),
               dict(SCREENS[0], name="y")]
    assert affected.select(screens, [C + "recap/RecapPage.jsx"]) == ["x"]


# Snapshot
class Runner:
    def __init__(self):
        self.cmds = []

    def __call__(self, cmd):
        self.cmds.append(cmd)
        if cmd[0] == "mv":
            pathlib.Path(cmd[2]).write_text("dump")


def test_ensure_seeds_and_saves_once_then_restores(tmp_path):
    run, seeded = Runner(), []
    assert snapshot.ensure(8079, lambda: seeded.append(1), run, tmp_path) == "seeded"
    assert seeded == [1] and "pg_dump -Fc" in run.cmds[0][3] and "fit_8079" in run.cmds[0][3]
    run.cmds.clear()
    assert snapshot.ensure(8079, lambda: seeded.append(2), run, tmp_path) == "restored"
    assert seeded == [1]
    assert "dropdb --if-exists --force fit_8079 && createdb fit_8079" in run.cmds[0][3]
    assert run.cmds[1][3].startswith("pg_restore --no-owner -d fit_8079 ")


def test_restore_without_snapshot_does_nothing(tmp_path):
    run = Runner()
    assert snapshot.restore(8079, run, tmp_path) is False and run.cmds == []


def test_save_drops_older_snapshots_of_the_port(tmp_path):
    (tmp_path / "fit-snap-8079-old.dump").write_text("x")
    (tmp_path / "fit-snap-8072-old.dump").write_text("x")
    snapshot.save(8079, Runner(), tmp_path, "new")
    assert sorted(p.name for p in tmp_path.iterdir()) == ["fit-snap-8072-old.dump", "fit-snap-8079-new.dump"]


def test_key_changes_with_date_backend_code_and_seeds_not_tests(tmp_path):
    for d in ("backend/workouts/migrations", "backend/workouts/tests", "backend/venv/lib", "tools/ui_atlas"):
        (tmp_path / d).mkdir(parents=True)
    (tmp_path / "tools/ui_atlas/seed.py").write_text("a")
    demo = tmp_path / "demo.py"
    demo.write_text("d")
    day = datetime.date(2026, 12, 21)

    def k():
        return snapshot.key(tmp_path, demo, day)
    keys = [k()]
    for f, text in (("backend/workouts/migrations/0001_x.py", "m"), ("backend/workouts/views.py", "v"),
                    ("tools/ui_atlas/seed.py", "b")):
        (tmp_path / f).write_text(text)
        keys.append(k())
    assert len(set(keys)) == 4
    for f in ("backend/workouts/tests.py", "backend/workouts/tests/test_a.py", "backend/workouts/test_b.py",
              "backend/venv/lib/x.py"):
        (tmp_path / f).write_text("t")
    assert k() == keys[-1]
    assert snapshot.key(tmp_path, demo, day + datetime.timedelta(days=1)) != keys[-1]


def test_key_defaults_to_new_york_today(tmp_path):
    import zoneinfo
    today = datetime.datetime.now(zoneinfo.ZoneInfo("America/New_York")).date()
    assert snapshot.key(tmp_path, tmp_path / "x") == snapshot.key(tmp_path, tmp_path / "x", today)


def test_app_shell_files_select_every_state():
    every = [s["name"] for s in SCREENS]
    shell = affected.app_shell()
    for f in ("contexts/NavigationContext.jsx", "contexts/AuthContext.jsx",
              "contexts/PreferencesContext.jsx", "utils/pageMotion.js"):
        path = "frontend/src/" + f
        if (affected.ROOT / path).is_file():
            assert path in shell, path
            assert names([path]) == every, path
    assert not any(e in shell for es in affected.ENTRIES.values() for e in es)


def _have(rev):
    return subprocess.run(["git", "-C", str(affected.ROOT), "cat-file", "-e", rev + "^{commit}"]).returncode == 0


@pytest.mark.skipif(not _have("40005b4"), reason="commit not in this checkout")
@pytest.mark.parametrize("rng", ["40005b4~1..40005b4", "40005b4~1...40005b4"])
def test_real_range_selects_the_exercise_detail_states(rng):
    changed = affected.changed_paths(rng, worktree=False)
    assert changed == [C + "exercises/ExerciseDetailPage.jsx", C + "exercises/__tests__/ExerciseDetailPage.test.jsx"]
    picked = names(changed, affected.base_screens(rng))
    assert picked == [s["name"] for s in SCREENS if s["route"] == "/exercises/:id"  # or a back flow passes it
                          or "/exercises/:id" in {v for f in s.get("back", ()) for v in f["via"]}]


@pytest.mark.skipif(not _have("40005b4"), reason="commit not in this checkout")
def test_three_dot_base_is_the_merge_base():
    assert affected.range_base("40005b4~1...40005b4") == affected.git("rev-parse", "40005b4~1").strip()


def test_only_without_a_match_stops_before_touching_anything(tmp_path):
    out = tmp_path / "atlas"
    r = subprocess.run([sys.executable, str(pathlib.Path(__file__).with_name("atlas.py")), "--url", "http://127.0.0.1:1",
                        "--only", "no such state", "--out", str(out)], capture_output=True, text=True)
    assert r.returncode == 1
    assert "no state matches" in r.stderr and "Traceback" not in r.stderr
    assert not out.exists()
