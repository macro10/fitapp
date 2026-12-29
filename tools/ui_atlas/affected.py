"""Which atlas states a change touches (atlas.py --changed <git range>).

Each route has an entry component (ENTRIES); a state covers its entry plus everything the entry imports, followed
through frontend/src (relative and `@/` imports, lazy import() too, CSS @import), plus the state's own `files` globs, if any
(for steps that end on another page). A changed file then selects:
- frontend/src file in the app shell (what index.js/App.jsx import, walk stopped at the ENTRIES files) -> all
- frontend/src file in some state's import closure -> those states
- frontend/src tests (__tests__, *.test.*) -> none
- any other frontend file (not imported by any page, package.json, public/, config) -> all
- tools/ui_atlas/screens.py -> the states whose entry is new or differs from the range's base
- tools/ui_atlas/atlas.py or seed.py -> all; the rest of tools/ui_atlas -> none
- backend tests and *.md -> none; any other backend file (API, migrations) -> all (any page may read the API)
- anything else (docs, .scratch, *.md) -> none
"""
import fnmatch
import functools
import pathlib
import re
import subprocess

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / "frontend" / "src"
C = "frontend/src/components/"
ENTRIES = {
    "/": [C + "WorkoutListPage.jsx", C + "Layout.jsx"],
    "/analytics": [C + "analytics/AnalyticsPage.jsx", C + "Layout.jsx"],
    "/analytics/volume": [C + "analytics/AnalyticsPage.jsx", C + "Layout.jsx"],  # redirects to /analytics
    "/friends": [C + "friends/FeedPage.jsx", C + "Layout.jsx"],
    "/auth": [C + "AuthPage.jsx"],
    "/body-weight": [C + "BodyWeightPage.jsx"],
    "/dev/components": [C + "dev/ComponentGallery.jsx"],
    "/exercises/:id": [C + "exercises/ExerciseDetailPage.jsx"],
    "/friends/crew": [C + "crew/CrewPage.jsx"],
    "/friends/manage": [C + "friends/FriendsPage.jsx"],
    "/friends/people/:id": [C + "friends/FriendPage.jsx"],
    "/friends/workouts/:id": [C + "friends/FriendWorkoutPage.jsx"],
    "/areas/:group": [C + "areas/AreaPage.jsx", C + "areas/AreaStrength.jsx", C + "areas/LiftHero.jsx", C + "areas/LiftRow.jsx", C + "areas/LiftsList.jsx", C + "areas/MuscleChips.jsx", C + "areas/PeriodSwitch.jsx", C + "areas/StartAreaButton.jsx", C + "areas/WeeklySets.jsx", "frontend/src/utils/weeklySets.js"],
    "/goals/:id": [C + "goals/SetGoalPage.jsx"],
    "/goals/new": [C + "goals/SetGoalPage.jsx"],
    "/goals/reached": [C + "goals/ReachedGoalsPage.jsx"],
    "/invite/:token": [C + "friends/InviteRedeemPage.jsx"],
    "/log": [C + "WorkoutListPage.jsx", C + "Layout.jsx"],  # redirects to /
    "/log/:draftId": [C + "workoutLogger/WorkoutLoggerPage.jsx"],
    "/log/:draftId/add": [C + "workoutLogger/ExerciseSelectorPage.jsx"],
    "/log/:draftId/exercise/:itemKey": [C + "workoutLogger/WorkoutLoggerPage.jsx"],
    "/recap": [C + "recap/RecapsPage.jsx"],
    "/recap/:monday": [C + "recap/RecapPage.jsx"],
    "/workout/exercise-selector": [C + "workoutLogger/ExerciseSelectorPage.jsx"],
    "/workouts/:id": [C + "WorkoutDetailPage.jsx", C + "areas/AreaChips.jsx"],
    "/workouts/:id/summary": [C + "workoutLogger/FinishSummaryPage.jsx", C + "areas/AreaChips.jsx"],
}
SHELL = ("frontend/src/index.js", "frontend/src/App.jsx")
CSS_IMPORT = re.compile(r"""@import\s+(?:url\(\s*)?['"]([^'"]+)['"]""")
IMPORT = re.compile(r"""(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)['"]([^'"]+)['"]""", re.M)
EXTS = ("", ".jsx", ".js", ".tsx", ".ts", "/index.jsx", "/index.js")
ALL, NONE = "all", "none"


def rel(p):
    return pathlib.Path(p).resolve().relative_to(ROOT).as_posix()


def resolve(spec, importer):
    if spec.startswith("@/"):
        base = SRC / spec[2:]
    elif spec.startswith("."):
        base = importer.parent / spec
    else:
        return None  # a package
    for ext in EXTS:
        f = pathlib.Path(str(base) + ext)
        if f.is_file():
            return f.resolve()
    return None


def closure(entries, stop=()):
    """Repo-relative files reached from entries; files in stop are neither included nor walked."""
    return set(_closure(str(ROOT), tuple(entries), tuple(stop)))


def app_shell():
    """What every page renders inside: index.js/App.jsx and their imports, not the route entry pages."""
    return closure(SHELL, sorted({e for es in ENTRIES.values() for e in es}))


@functools.lru_cache(maxsize=None)
def _closure(root, entries, stop):  # root in the key so a test that swaps ROOT gets its own walk
    seen, todo, stops = set(), [ROOT / e for e in entries], {(ROOT / s).resolve() for s in stop}
    while todo:
        f = todo.pop().resolve()
        if f in seen or f in stops or not f.is_file():
            continue
        seen.add(f)
        pattern = IMPORT if f.suffix in (".js", ".jsx", ".ts", ".tsx") else CSS_IMPORT if f.suffix == ".css" else None
        if pattern:
            todo += [r for r in (resolve(s, f) for s in pattern.findall(f.read_text())) if r]
    return frozenset(rel(f) for f in seen)


def state_files(screens):
    """name -> set of repo-relative files (closure of the route's entries) plus the state's `files` globs."""
    cache, out = {}, {}
    for s in screens:
        r = s["route"]
        if r not in cache:
            cache[r] = closure(ENTRIES[r])
        files = set(cache[r])
        for v in {v for f in s.get("back", ()) for v in f["via"]}:  # back flows pass these routes too
            if v not in cache:
                cache[v] = closure(ENTRIES[v])
            files |= cache[v]
        out[s["name"]] = (files, tuple(s.get("files", ())))
    return out


def is_test(path):
    return "/__tests__/" in path or re.search(r"\.test\.[jt]sx?$", path) or path.startswith("frontend/src/test/") \
        or path.endswith("setupTests.js")


def classify(path):
    """ALL, NONE or "map" (look the file up in the state closures)."""
    if path.startswith("frontend/"):
        if path.startswith("frontend/src/"):
            return NONE if is_test(path) else "map"
        return ALL
    if path.startswith("tools/ui_atlas/"):
        return ALL if path.rpartition("/")[2] in ("atlas.py", "seed.py", "tap.py", "back.py", "textbudget.py", "jump.py") else NONE
    if path.startswith("backend/"):
        return NONE if re.search(r"(^|/)tests?(/|\.py$|_)", path) or path.endswith(".md") else ALL
    return NONE


def select(screens, changed, old_screens=None):
    """Names of the states a list of changed repo-relative paths touches, in registry order."""
    files, shell = state_files(screens), app_shell()
    picked = set()
    old = {s["name"]: s for s in (old_screens or [])}
    for path in changed:
        kind = classify(path)
        if kind == ALL or (kind == "map" and path in shell):
            return [s["name"] for s in screens]
        if path == "tools/ui_atlas/screens.py":
            picked |= {s["name"] for s in screens if old_screens is None or old.get(s["name"]) != s}
        elif kind == "map":
            hit = {n for n, (fs, globs) in files.items()
                   if path in fs or any(fnmatch.fnmatch(path, g) for g in globs)}
            if not hit:  # App-level (providers, keepers) or not imported by any page: can affect every state
                return [s["name"] for s in screens]
            picked |= hit
    return [s["name"] for s in screens if s["name"] in picked]


def git(*args):
    return subprocess.run(["git", "-C", str(ROOT), *args], check=True, capture_output=True, text=True).stdout


def changed_paths(rng, worktree=True):
    """`A..B` = committed changes (`A...B`: since their merge-base); a single rev = that rev vs the working tree.
    Uncommitted work (git diff HEAD, untracked files) is always included unless worktree=False."""
    paths = git("diff", "--name-only", rng).split()
    if worktree:
        paths += git("diff", "--name-only", "HEAD").split() + git("ls-files", "--others", "--exclude-standard").split()
    return sorted(set(paths))


def range_base(rng):
    """The commit screens.py is compared with: A of A..B, merge-base of A...B (what git diff A...B diffs from)."""
    if "..." in rng:
        a, b = rng.split("...", 1)
        return git("merge-base", a or "HEAD", b or "HEAD").strip()
    return rng.split("..")[0] or "HEAD"


def base_screens(rng):
    """SCREENS as of the range's base, or None when screens.py didn't exist there."""
    base = range_base(rng)
    try:
        text = git("show", f"{base}:tools/ui_atlas/screens.py")
    except subprocess.CalledProcessError:
        return None
    ns = {}
    exec(compile(text, "screens@" + base, "exec"), ns)  # noqa: S102 (our own file at an earlier commit)
    return ns["SCREENS"]
