"""Seed once, then restore a database snapshot (atlas.py --snapshot, fit-app start ... --fast).

The snapshot of the app on port P (database fit_P, as fit-app names it) is /tmp/fit-snap-P-<key>.dump, where the key
hashes everything that shapes the seeded database: today's America/New_York date (seeds place workouts relative
to today), every backend .py file but tests (seeds go through the API; migrations included), tools/ui_atlas/seed.py
and fit-app's demo seed.
A changed key means no snapshot: seed again and save a new one.

python3 tools/ui_atlas/snapshot.py restore --port 8071   # exit 1 when there is no snapshot for the current key
python3 tools/ui_atlas/snapshot.py save --port 8071
"""
import argparse
import datetime
import hashlib
import pathlib
import shlex
import subprocess
import re
import sys
import zoneinfo

ROOT = pathlib.Path(__file__).resolve().parents[2]
DEMO_SEED = pathlib.Path("/home/claude/orch/seed.py")
DIR = pathlib.Path("/tmp")


SKIP_DIRS = {"venv", ".venv", "node_modules", "__pycache__", "static"}
TEST = re.compile(r"(^|/)tests?(/|\.py$|_)")


def backend_files(root):
    out = []
    for f in (root / "backend").rglob("*.py"):
        r = f.relative_to(root)
        if not SKIP_DIRS & set(r.parts) and not TEST.search(r.as_posix()):
            out.append(f)
    return sorted(out)


def key(root=ROOT, demo_seed=DEMO_SEED, today=None):
    today = today or datetime.datetime.now(zoneinfo.ZoneInfo("America/New_York")).date()
    h = hashlib.sha256(today.isoformat().encode() + b"\0")
    for f in backend_files(root) + [root / "tools/ui_atlas/seed.py", pathlib.Path(demo_seed)]:
        if f.is_file():
            h.update(str(f).replace(str(root), "").encode() + b"\0" + f.read_bytes() + b"\0")
    return h.hexdigest()[:12]


def path(port, k, directory=DIR):
    return pathlib.Path(directory) / f"fit-snap-{port}-{k}.dump"


def pg(cmd):
    """A postgres command run as the postgres user from / (as fit-app does)."""
    return ["su", "postgres", "-c", cmd]


def save_cmds(port, dump):
    tmp = f"{dump}.tmp"
    return [pg(f"pg_dump -Fc -f {shlex.quote(tmp)} fit_{port}"), ["mv", tmp, str(dump)]]


def restore_cmds(port, dump):
    db = f"fit_{port}"
    return [pg(f"dropdb --if-exists --force {db} && createdb {db}"),
            pg(f"pg_restore --no-owner -d {db} {shlex.quote(str(dump))}")]


def run_all(cmds, run):
    for c in cmds:
        run(c)


def sh(cmd):
    subprocess.run(cmd, check=True, cwd="/", stdout=subprocess.DEVNULL)


def restore(port, run=sh, directory=DIR, k=None):
    """Restore the snapshot for the current key; False when there is none."""
    dump = path(port, k or key(), directory)
    if not dump.is_file():
        return False
    run_all(restore_cmds(port, dump), run)
    return True


def save(port, run=sh, directory=DIR, k=None):
    k = k or key()
    for old in pathlib.Path(directory).glob(f"fit-snap-{port}-*.dump"):  # one snapshot per port
        if old.name != path(port, k, directory).name:
            old.unlink()
    dump = path(port, k, directory)
    run_all(save_cmds(port, dump), run)
    if run is sh:
        subprocess.run(["chmod", "644", str(dump)], check=False)
    return dump


def ensure(port, seed, run=sh, directory=DIR):
    """Restore the snapshot, or seed (a callable) and save one. Returns "restored" or "seeded"."""
    k = key()
    if restore(port, run, directory, k):
        return "restored"
    seed()
    save(port, run, directory, k)
    return "seeded"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("action", choices=("save", "restore"))
    ap.add_argument("--port", type=int, required=True)
    a = ap.parse_args()
    if a.action == "save":
        print(save(a.port))
    elif not restore(a.port):
        print(f"no snapshot for port {a.port} (key {key()})")
        sys.exit(1)


if __name__ == "__main__":
    main()
