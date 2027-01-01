"""UI atlas: a full-page screenshot of every screen state in screens.py, an index.md and contact sheets.

python tools/ui_atlas/atlas.py --url http://127.0.0.1:8071 [--out ui-atlas] [--only feed,workout]
       [--themes light,dark] [--width 390]
Needs the seeded world (seed.py). A state that fails is recorded in index.md, never fatal.
"""
import argparse
import datetime as dt
import json
import pathlib
import re
import shutil
import sys
import time

import requests
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import back  # noqa: E402
import bigtext  # noqa: E402
import jump  # noqa: E402
import tap  # noqa: E402
import textbudget  # noqa: E402
from screens import DRAFT_ID, SCREENS  # noqa: E402

PASSWORD = "demo-Pass-123"
OUTLINE_WORDS = 250
ROLES = ("button", "menuitem", "link", "tab", "switch", "radio")
OVERLAY = "[role=dialog]:visible, [role=alertdialog]:visible, [role=menu]:visible"


def login(base, user):
    r = requests.post(base + "/api/login/", json={"username": user, "password": PASSWORD})
    r.raise_for_status()
    return r.json()


class FreshTokens(dict):
    """Login tokens per user, renewed before they get old: an access token lives 5 minutes and a run takes longer,
    so tokens kept from the start made later states load with 401s (the app recovers, the console lines stay)."""
    MAX_AGE = 120  # seconds; leaves a state 3 minutes of its own

    def __init__(self, base, users, login=None, clock=time.time):
        super().__init__()
        self.base, self.login, self.clock, self.at = base, login or globals()["login"], clock, {}
        for user in users:
            self[user]

    def __getitem__(self, user):
        if user not in self.at or self.clock() - self.at[user] > self.MAX_AGE:
            self[user] = self.login(self.base, user)
            self.at[user] = self.clock()
        return super().__getitem__(user)


def listify(x):
    return x.get("results", x) if isinstance(x, dict) else x


def resolve_ids(base, tok):
    get = lambda p: requests.get(base + "/api/" + p, headers={"Authorization": "Bearer " + tok["access"]}).json()
    ids = {}
    tries = {
        "workout": lambda: max(listify(get("workouts/?summary=1")), key=lambda w: (w["date"], w["id"]))["id"],
        # the newest Chest and Back session: two areas, earlier sessions of the same kind (Session Glance)
        "two_area_workout": lambda: max((w for w in listify(get("workouts/?summary=1")) if w["name"] == "Chest and Back Workout"),
                                        key=lambda w: (w["date"], w["id"]))["id"],
        "friend_workout": lambda: next(i["workout_id"] for i in get("feed/")["results"] if not i["is_own"]),
        "friend": lambda: next(f["id"] for f in get("friends/")["friends"] if f["username"] == "Noah"),
        "invite": lambda: get("invite-link/")["token"],
        "goal": lambda: listify(get("strength-goals/"))[0]["id"],
    }
    ex = listify(get("exercises/"))
    by = {e["name"]: e["id"] for e in ex}
    tries.update({
        "bench": lambda: by["Barbell Bench Press - Medium Grip"],
        "custom": lambda: by["Landmine Press"],
        "stale": lambda: by["Dumbbell Bench Press"],
        "top": lambda: by.get("Dumbbell Shoulder Press") or by["Dumbbell Bicep Curl"],
        "old": lambda: by["Dumbbell Flyes"],
        "pull": lambda: next(e["id"] for e in ex if e.get("body_weight_share") and "ull" in e["name"]),
        "run": lambda: next(e["id"] for e in ex if e["category"] == "cardio"),
        "never": lambda: next(e["id"] for e in sorted(ex, key=lambda e: e["name"])
                              if not e.get("is_custom") and not listify(get(f"exercises/{e['id']}/history/?limit=1"))),
    })
    for k, f in tries.items():
        try:
            ids[k] = f()
        except Exception as e:  # recorded: states needing it fail with a KeyError
            print(f"  ! id {k}: {e!r}")
    today = dt.date.today()
    ids["monday"] = (today - dt.timedelta(days=today.weekday() + 7)).isoformat()
    return ids


def lift_names(base, tok):
    """The names of the app's exercises, for the big text check. Without them the run stops."""
    url = base + "/api/exercises/"
    try:
        r = requests.get(url, headers={"Authorization": "Bearer " + tok["access"]}, timeout=30)
        r.raise_for_status()
        names = [e["name"] for e in r.json()]
    except (requests.RequestException, ValueError, TypeError, KeyError) as e:
        sys.exit(f"big text check: could not read the exercise names from {url}: {type(e).__name__}: {e}")
    return names or sys.exit(f"big text check: no exercise names at {url}")


def draft_json(ids):
    """A workout in progress with one exercise done, as the app keeps it: an empty one is pruned on Home."""
    started = dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=30)
    bench = {"id": ids["bench"]}
    done = {"exercise": bench["id"], "sets": 3, "reps_per_set": [8, 8, 8],
            "weights_per_set": [135, 135, 135], "weight_unit": "lb"}
    return json.dumps({DRAFT_ID: {"id": DRAFT_ID, "createdAt": started.isoformat(), "name": "",
                                  "isCustomName": False, "exercises": [done], "current": None, "queue": []}})


def fail_with(status):
    """A mock: a number fails the call with that status; a list is the whole answer (200); a dict answers for real with those fields
    replaced (dotted paths into the JSON, a number for a place in a list, e.g. {"crew.challenge": None, "results.0.name": "Legs"}),
    or is the whole answer (200) when the real one is a 404."""
    if isinstance(status, list):
        def answer(route):
            route.fulfill(status=200, content_type="application/json", body=json.dumps(status))
        return answer
    if isinstance(status, dict):
        def patch(route):
            resp = route.fetch()
            if resp.status == 404:  # a mocked item that isn't in the database: nothing real to patch. Other errors (401, 500) stay visible
                route.fulfill(status=200, content_type="application/json", body=json.dumps(status))
                return
            body = resp.json()
            for path, value in status.items():
                *parents, last = path.split(".")
                node = body
                for k in parents:
                    node = node[int(k) if isinstance(node, list) else k]
                node[last] = value
            route.fulfill(response=resp, body=json.dumps(body), content_type="application/json")
        return patch
    def handler(route):
        route.fulfill(status=status, content_type="application/json", body='{"error":{"message":"atlas mock"}}')
    return handler


def locate(page, label):
    rx = re.compile(label, re.I)
    for role in ROLES:
        loc = page.get_by_role(role, name=rx)
        if loc.count():
            return loc.first
    return page.get_by_text(rx).first


def run_steps(page, steps):
    for step in steps:
        kind = step[0]
        if kind == "click":
            locate(page, step[1]).click(timeout=4000)
            page.wait_for_timeout(500)
        elif kind == "fill":
            page.get_by_label(re.compile(step[1], re.I)).first.fill(step[2])
        elif kind == "search":
            page.locator("input[type=search], input[placeholder*=earch i]").first.fill(step[1])
        elif kind == "press":
            page.keyboard.press(step[1])
        elif kind == "wait":
            page.wait_for_timeout(step[1])
        elif kind == "scroll":  # ("scroll", "#css-selector"): put that element at the top of the view (and the screenshot is of it)
            page.locator(step[1]).first.evaluate("el => el.scrollIntoView({block: 'start'})")
            page.wait_for_timeout(300)
        elif kind == "hold":  # ("hold", "css selector", 0.5): a finger on that element, at that share of its width, not let go
            el = page.locator(step[1]).last
            el.scroll_into_view_if_needed()
            box = el.bounding_box()
            page.mouse.move(0, 0)  # a mouse left on the chart would hold its own point
            page.context.new_cdp_session(page).send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [
                {"x": box["x"] + box["width"] * step[2], "y": box["y"] + box["height"] / 2}]})
            page.wait_for_timeout(200)


def check_expect(page, expect):
    """expect = "role:name regex" (no role = heading); FAILED when it isn't visible within 3 s. "!role:..." = must not be there.
    A list = every one of them, in order."""
    if isinstance(expect, (list, tuple)):
        for one in expect:
            check_expect(page, one)
        return
    gone, expect = expect.startswith("!"), expect.removeprefix("!")
    role, _, name = expect.rpartition(":")
    loc = page.get_by_role(role or "heading", name=re.compile(name, re.I)).first
    try:
        loc.wait_for(state="hidden" if gone else "visible", timeout=3000)
    except Exception:
        raise AssertionError(f"{'unexpected' if gone else 'expected'} {role or 'heading'} '{name}' {'still' if gone else 'not'} visible")


def overlay_box(page):
    """Box (CSS px) of the topmost open sheet, dialog or menu, or None."""
    loc = page.locator(OVERLAY)
    return loc.last.bounding_box() if loc.count() else None


def outline(page):
    try:
        text = page.locator("body").aria_snapshot()
    except Exception:
        text = json.dumps(page.accessibility.snapshot())
    words = text.split()
    cut = " ".join(words[:OUTLINE_WORDS])
    lines, n = [], 0
    for line in text.splitlines():  # keep line structure until the word budget is spent
        n += len(line.split())
        if n > OUTLINE_WORDS:
            lines.append("  ... (cut)")
            break
        lines.append(line)
    return "\n".join(lines) if lines else cut


def new_context(browser, base, state, theme, width, tokens, ids, **kw):
    ctx = browser.new_context(base_url=base, viewport={"width": width, "height": 844}, device_scale_factor=2,
                              timezone_id="America/New_York", **kw)
    init = f"localStorage.setItem('theme','{theme}');"
    user = state.get("user", "atlas")
    if user:
        t = tokens[user]
        init += (f"localStorage.setItem('token','{t['access']}');localStorage.setItem('refresh','{t['refresh']}');"
                 f"localStorage.setItem('username','{user}');")
    if state.get("draft"):
        init += f"localStorage.setItem('workoutDrafts', {json.dumps(draft_json(ids))});"
    for key, value in state.get("storage", {}).items():
        init += f"localStorage.setItem({json.dumps(key)}, {json.dumps(value)});"
    if state.get("nav_state"):  # what the app passes along when it opens the page itself (React Router keeps it under `usr`)
        init += f"if (!history.state) history.replaceState({{usr: {json.dumps(state['nav_state'])}}}, '');"
    ctx.add_init_script(init)
    return ctx


def run_back(browser, base, state, width, tokens, ids):
    """[(name, status, text)] (back.results) for the state's back flows, each in a fresh touch context; created workouts deleted."""
    user = state.get("user", "atlas")
    out = []
    for flow in state["back"]:
        ctx = new_context(browser, base, {"user": user}, "light", width, tokens, ids, has_touch=True)
        page = ctx.new_page()
        try:
            probs = back.run_flow(page, flow)
        except Exception as e:
            probs = [f"{type(e).__name__}: {str(e).splitlines()[0][:150]}"]
        ctx.close()
        for wid in flow.pop("created", ()):
            requests.delete(f"{base}/api/workouts/{wid}/", headers={"Authorization": f"Bearer {tokens[user]['access']}"},
                            timeout=20)
        out += back.results(flow, probs)
    return out


def page_path(state, ids):
    return re.sub(r"\{(\w+)\}", lambda m: str(ids[m.group(1)]), state["path"])


def open_state(page, state, ids):
    """Open the state's path and run its steps; returns the path."""
    path = page_path(state, ids)
    page.goto(path, wait_until="load", timeout=20000)
    try:
        page.wait_for_load_state("networkidle", timeout=6000)
    except Exception:
        pass  # polling or retrying pages never go idle
    page.wait_for_timeout(700)
    run_steps(page, state["steps"])
    return path


SEEN_STRAYS = {}  # state path -> strays already reported (tap.new_strays)


def run_tap(browser, base, state, width, tokens, ids, seen=SEEN_STRAYS):
    """(index line, failed?) of the state's tap check (tap.py): the state is opened (goto + steps) before collecting and
    before each tap, each time in a new context. What an earlier opening kept in localStorage can change what a page
    shows (/log goes to Home with the kept list already loaded, and Home then holds back its "Your week" card)."""
    contexts = []

    def close():
        while contexts:
            contexts.pop().close()

    def fresh():
        close()
        contexts.append(new_context(browser, base, state, "light", width, tokens, ids, has_touch=True))
        page = contexts[0].new_page()
        for glob, status in state.get("mock", []):
            page.route(glob, fail_with(status))
        open_state(page, state, ids)
        page.wait_for_timeout(600)
        return page

    def guarded(fn):
        try:
            return fn(fresh())
        except Exception as e:
            return [f"{type(e).__name__}: {str(e).splitlines()[0][:120]}"]

    try:
        found = {}
        got = guarded(lambda page: found.update(c=tap.collect(page)) or tap.strays(page))
        probs = tap.new_strays(seen, state["path"], got) if "c" in found else got
        targets, skipped, capped = tap.pick(found.get("c", []))
        passed = 0
        for c in targets:
            p = guarded(lambda page: tap.tap_one(page, c, state.get("mock", [])))
            if p:
                probs.append(f"{c['name'] or c['role']}: {'; '.join(p)}")
            else:
                passed += 1
        return tap.summary(passed, probs, skipped, capped), bool(probs)
    finally:
        close()


def run_jump(browser, base, state, width, tokens, ids, seen, states):
    """(index line, failed?) of the state's jump check (jump.py), once per page: `seen` = {page: the state it was judged
    with}. `states` = this run's: a redirect to one of their pages is judged there."""
    name = jump.page_name(state, SCREENS)
    if name in seen:
        return f"jump: n/a (same page as '{seen[name]}', judged as it opens, without steps)", False
    seen[name] = state["name"]
    ctx = new_context(browser, base, state, "light", width, tokens, ids)
    page = ctx.new_page()
    for glob, status in state.get("mock", []):
        page.route(glob, fail_with(status))
    judged = {page_path(s, ids) for s in states if jump.same_setting(s, state)}
    try:
        got = jump.check(page, page_path(state, ids), judged)
    except Exception as e:
        return f"jump: FAIL: {type(e).__name__}: {str(e).splitlines()[0][:150]}", True
    finally:
        ctx.close()
    if got["redirect"] in judged:
        return f"jump: n/a (redirect to {got['redirect']}, judged there)", False
    if not got["answers"]:
        return "jump: n/a (loads no data)", False
    if got["redirect"]:  # judged here: the known jumps are those of the page it lands on
        name = next((jump.page_name(s, SCREENS) for s in SCREENS
                     if jump.same_setting(s, state) and page_path(s, ids) == got["redirect"]), name)
    status, text = jump.verdict(name, got["problems"], unjudged=got["unjudged"], like=state.get("like"))
    return f"jump: {text}", status in ("fail", "xpass")


def open_big(browser, base, state, tokens, ids, shift=0):
    """(page, path it asked for) of a state at 320 px with 200% text, its clock moved by `shift` ms. The caller closes
    page.context."""
    ctx = new_context(browser, base, state, "light", bigtext.WIDTH, tokens, ids)
    ctx.add_init_script(bigtext.BIG_FONT)
    if shift:
        ctx.add_init_script(bigtext.clock_js(shift))
    page = ctx.new_page()
    for glob, status in state.get("mock", []):
        page.route(glob, fail_with(status))
    try:
        return page, open_state(page, state, ids)
    except Exception:
        ctx.close()
        raise


def on_other_days(browser, base, state, tokens, ids):
    """(problems per other day, days on which the state could not be opened)"""
    found, failed = [], 0
    for shift in bigtext.other_days():
        page = None
        try:
            page, _ = open_big(browser, base, state, tokens, ids, shift)
            found.append(bigtext.problems_of(bigtext.look(page)))
        except Exception:  # a step can ask for something that only today shows
            failed += 1
        finally:
            if page:
                page.context.close()
    return found, failed


def run_bigtext(browser, base, state, tokens, ids, seen, states, known):
    """(index line, failed?) of the state's big text check (bigtext.py), once per page and steps: `seen` = {page: the state
    it was judged with}. `states` = this run's: a redirect to one of their pages is judged there.
    `known`: bigtext.Known."""
    if state["name"].startswith("Dev - "):
        return "bigtext: n/a (developer page)", False
    name = bigtext.page_name(state, SCREENS)
    if name in seen:
        return f"bigtext: n/a (shows the same as '{seen[name]}')", False
    seen[name] = state["name"]
    page = None
    try:
        page, path = open_big(browser, base, state, tokens, ids)
        if state.get("expect"):
            check_expect(page, state["expect"])
        landed = page.url.replace(base, "")
        if not state["steps"] and landed != path and any(
                not s["steps"] and jump.same_setting(s, state) and page_path(s, ids) == landed for s in states):
            return f"bigtext: n/a (redirect to {landed}, judged there)", False
        if not state["steps"] and landed != path:  # judged here: the known problems are those of the page it lands on
            name = next((bigtext.page_name(s, SCREENS) for s in SCREENS
                         if not s["steps"] and jump.same_setting(s, state) and page_path(s, ids) == landed), name)
        got = bigtext.look(page)
    except Exception as e:
        return f"bigtext: FAIL: {type(e).__name__}: {str(e).splitlines()[0][:150]}", True
    finally:
        if page:
            page.context.close()
    if not any(i["kind"] == "text" for i in got["items"]):
        return "bigtext: FAIL: not judged, no text on the page", True
    others, unopened = on_other_days(browser, base, state, tokens, ids) if known.update else ([], 0)
    text, failed = known.verdict(name, bigtext.problems_of(got), others, state.get("like"))
    return f"bigtext: {text}" + (f" (not opened on {unopened} other days)" if unopened else ""), failed


def capture(browser, base, state, theme, width, tokens, ids, png, text=False, overlay_back=True):
    ctx = new_context(browser, base, state, theme, width, tokens, ids)
    page = ctx.new_page()
    errors = []
    console_ok = state.get("console_ok")  # regex of console errors this state is meant to cause
    expected = lambda text: bool(console_ok and re.search(console_ok, text, re.I))
    page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" and not expected(m.text) else None)
    page.on("pageerror", lambda e: None if expected(str(e)) else errors.append("PAGEERROR " + str(e)[:200]))
    for glob, status in state.get("mock", []):
        page.route(glob, fail_with(status))
    info = {"errors": errors, "error": None, "box": None}
    try:
        info["path"] = open_state(page, state, ids)
        page.wait_for_timeout(600)
        if state.get("expect"):
            check_expect(page, state["expect"])
        info["box"] = overlay_box(page)
        info["final_url"] = page.url.replace(base, "")
        info["sideways"] = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        info["outline"] = outline(page)
        if text:
            info["cards"] = textbudget.count(page)
            info["words"] = textbudget.page_words(page)
    except Exception as e:
        info["error"] = f"{type(e).__name__}: {str(e).splitlines()[0][:200]}"
    try:
        page.mouse.move(0, 0)  # no hover state left on the last clicked control
        page.wait_for_timeout(300)  # let transition-colors (150 ms) finish fading the hover tint out
        # an open overlay scroll-locks the page: the viewport is what the user sees
        target = next((st[1] for st in state["steps"] if st[0] == "scroll"), None)
        if target and not info.get("box"):  # a scroll step names the part to show: shoot that element alone
            page.locator(target).first.screenshot(path=str(png))
        else:
            page.screenshot(path=str(png), full_page=not info.get("box"))
    except Exception as e:
        info["error"] = info["error"] or f"screenshot: {e}"
    if overlay_back and back.is_overlay(state) and theme == state["themes"][0] and not info["error"]:
        try:
            info["overlay_back"] = back.overlay_closes(page)
        except Exception as e:
            info["overlay_back"] = [f"{type(e).__name__}: {str(e).splitlines()[0][:150]}"]
    ctx.close()
    return info


def contact_sheets(shots, out, width):
    (out / "sheets").mkdir(exist_ok=True)
    cw, ch, band, cols = 520, 1000, 34, 3
    try:
        font = ImageFont.truetype("DejaVuSans.ttf", 18)
    except OSError:
        font = ImageFont.load_default()
    for n in range(0, len(shots), 6):
        group = shots[n:n + 6]
        rows = (len(group) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * cw + (cols + 1) * 10, rows * (ch + band) + (rows + 1) * 10), "#d9d9d9")
        draw = ImageDraw.Draw(sheet)
        for i, (label, png, box) in enumerate(group):
            x, y = 10 + (i % cols) * (cw + 10), 10 + (i // cols) * (ch + band + 10)
            draw.text((x + 4, y + 6), label[:48], fill="black", font=font)
            if png.exists():
                im = Image.open(png).convert("RGB")
                scale = cw / im.width
                im = im.resize((cw, int(im.height * scale)))
                y0 = 0
                if box:  # show the open sheet/dialog/menu: its bottom (or its top when it is taller than a tile)
                    css = cw / width
                    top, bottom = box["y"] * css, min(im.height, (box["y"] + box["height"]) * css)
                    y0 = int(max(0, min(top, bottom - ch)))
                sheet.paste(im.crop((0, y0, cw, min(y0 + ch, im.height))), (x, y + band))
        sheet.save(out / "sheets" / f"{n // 6 + 1:02d}.png")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8071")
    ap.add_argument("--out", default="ui-atlas")
    ap.add_argument("--only", help="comma list; states whose name contains one of them (case-insensitive)")
    ap.add_argument("--themes", default="light,dark")
    ap.add_argument("--any-theme", action="store_true", help="shoot every --themes theme for each state, even ones listed light-only")
    ap.add_argument("--width", type=int, default=390)
    ap.add_argument("--changed", metavar="RANGE", help="only the states a git range touches (A..B, or one rev = vs the "
                    "working tree); see affected.py")
    ap.add_argument("--no-tap", action="store_true", help="skip the tap check (tap.py)")
    ap.add_argument("--no-jump", action="store_true", help="skip the jump check (jump.py)")
    ap.add_argument("--no-bigtext", action="store_true", help="skip the big text check (bigtext.py)")
    ap.add_argument("--update-bigtext-known", action="store_true", help="record the big text problems of this run's states "
                    "as known (bigtext_known.json); never for new work")
    ap.add_argument("--no-back", action="store_true", help="skip the back flows and the overlay-close checks (back.py)")
    ap.add_argument("--no-text-budget", action="store_true", help="skip the text budget check (textbudget.py)")
    ap.add_argument("--snapshot", action="store_true", help="restore the seeded-database snapshot for this port, or "
                    "run seed.py and save one (snapshot.py)")
    a = ap.parse_args()
    big_text = not a.no_bigtext and a.width == 390 and "light" in a.themes.split(",")
    if a.update_bigtext_known and not big_text:
        ap.error("--update-bigtext-known needs the big text check: --width 390, light, no --no-bigtext")
    only = [o.strip().lower() for o in a.only.split(",")] if a.only else None
    states = [s for s in SCREENS if not only or any(o in s["name"].lower() for o in only)]
    if not states:
        sys.exit(f"no state matches --only {a.only!r}")
    base, out = a.url.rstrip("/"), pathlib.Path(a.out)
    t0 = time.time()
    if a.snapshot:
        import subprocess
        import urllib.parse
        import snapshot
        seed = pathlib.Path(__file__).with_name("seed.py")
        how = snapshot.ensure(urllib.parse.urlsplit(base).port or 80,
                              lambda: subprocess.run([sys.executable, str(seed), "--url", base], check=True))
        print(f"database {how} in {time.time() - t0:.1f}s")
    if not a.only and not a.changed:  # a full run replaces the whole atlas: no stale shots or sheets
        for d in ("shots", "sheets"):
            shutil.rmtree(out / d, ignore_errors=True)
    (out / "shots").mkdir(parents=True, exist_ok=True)
    themes = a.themes.split(",")
    if a.changed:
        import affected
        picked = set(affected.select(SCREENS, affected.changed_paths(a.changed), affected.base_screens(a.changed)))
        states = [s for s in states if s["name"] in picked]
        print(f"--changed {a.changed}: {len(states)} of {len(SCREENS)} states: {', '.join(s['name'] for s in states)}")
        if not states:
            return
    users = {s.get("user", "atlas") for s in states} - {None}
    tokens = FreshTokens(base, users | {"atlas"})
    ids = resolve_ids(base, tokens["atlas"])
    if big_text:
        bigtext.use_lifts(lift_names(base, tokens["atlas"]))
    start, md, shots, failed, back_counts = time.time(), [], [], [], {}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        backs, done = {}, set()
        for s in states:
            if s.get("back") and not a.no_back:
                backs[s["name"]] = run_back(browser, base, s, a.width, tokens, ids)
                for name, _, text in backs[s["name"]]:
                    print(f"back {name}: {text}")
        taps = {}
        for s in ([] if a.no_tap else states):
            taps[s["name"]] = run_tap(browser, base, s, a.width, tokens, ids)
            print(f"{s['name']}: {taps[s['name']][0]}")
        jumps, pages, t_jump = {}, {}, time.time()
        if not a.no_jump and a.width == 390 and "light" in themes:
            for s in states:
                jumps[s["name"]] = run_jump(browser, base, s, a.width, tokens, ids, pages, states)
                print(f"{s['name']}: {jumps[s['name']][0]}")
            print(f"jump check: {len(pages)} pages, {(time.time() - t_jump) / len(states):.1f}s per state")
        bigs, pages, t_big, known = {}, {}, time.time(), bigtext.Known(a.update_bigtext_known)
        if big_text:
            for s in states:
                bigs[s["name"]] = run_bigtext(browser, base, s, tokens, ids, pages, states, known)
                print(f"{s['name']}: {bigs[s['name']][0]}")
            if a.update_bigtext_known:
                known.save()
            if known.fixed:
                print(f"bigtext fixed: remove from the known list: {', '.join(known.fixed)}")
            print(f"big text check: {len(pages)} pages, {(time.time() - t_big) / len(states):.1f}s per state")
        k = 0
        for s in states:
            for theme in (themes if a.any_theme else [t for t in s["themes"] if t in themes]):
                k += 1
                slug = re.sub(r"[^a-z0-9]+", "-", s["name"].lower()).strip("-")
                png = out / "shots" / f"{k:02d}-{slug}-{theme}.png"
                # the text budget is set for 390 px light: other widths wrap differently, dark shows the same text
                text = not a.no_text_budget and a.width == 390 and theme == "light"
                info = capture(browser, base, s, theme, a.width, tokens, ids, png, text=text, overlay_back=not a.no_back)
                print(f"{k:02d} {s['name']} [{theme}] {'FAIL ' + info['error'] if info['error'] else 'ok'}")
                label = f"{k:02d} {s['name']}" + (" (dark)" if theme == "dark" else "")
                shots.append((label, png, info.get("box")))
                how = " -> ".join(f"{st[0]} '{st[1]}'" for st in s["steps"]) or "open the path"
                extra = ", ".join(x for x in (s.get("draft") and "draft in browser",
                                              s.get("user", "atlas") is None and "logged out",
                                              s.get("mock") and f"mocked {s['mock']}") if x)
                md.append(f"## {k:02d} {s['name']} ({theme})\n")
                md.append(f"- path: `{info.get('path', s['path'])}` (route `{s['route']}`)"
                          f"{' -> ended at `' + info['final_url'] + '`' if info.get('final_url', info.get('path')) != info.get('path') else ''}")
                md.append(f"- reached: {how}{'; ' + extra if extra else ''}"
                          f"{'; expects ' + repr(s['expect']) if s.get('expect') else ''}")
                md.append(f"- png: `shots/{png.name}`, sheet {(k - 1) // 6 + 1:02d}")
                if info["error"]:
                    failed.append(label)
                    md.append(f"- FAILED: {info['error']}")
                md.append(f"- console errors: {'; '.join(info['errors'][:5]) or 'none'}")
                if s["name"] not in done:  # back result once per state
                    done.add(s["name"])
                    if s["name"] in backs:
                        results = backs[s["name"]]
                    elif "overlay_back" in info:
                        probs = info["overlay_back"]
                        results = [("overlay", "fail", "fail: " + "; ".join(probs)) if probs else
                                   ("overlay", "pass", "pass (overlay closes on Escape)")]
                    else:
                        results = []
                    for name, status, text in results:
                        md.append(f"- back: {text}" + ("" if name == "overlay" else f" ({name})"))
                        back_counts[status] = back_counts.get(status, 0) + 1
                        if status in back.FAILING:
                            failed.append(label + " (back)")
                    if a.no_back:
                        md.append("- back: skipped (--no-back)")
                    elif not results:
                        md.append(f"- back: n/a ({back.na_reason(s) or 'NO REASON GIVEN'})")
                    if s["name"] in taps:
                        md.append(f"- {taps[s['name']][0]}")
                        if taps[s["name"]][1]:
                            failed.append(label + " (tap)")
                    if s["name"] in jumps:
                        md.append(f"- {jumps[s['name']][0]}")
                        if jumps[s["name"]][1]:
                            failed.append(label + " (jump)")
                    if s["name"] in bigs:
                        md.append(f"- {bigs[s['name']][0]}")
                        if bigs[s["name"]][1]:
                            failed.append(label + " (bigtext)")
                if "cards" in info:
                    lines, over = textbudget.report(s["name"], info["cards"], info.get("words", 0))
                    md.extend(lines)
                    if over:
                        failed.append(label + " (text)")
                        print(f"{s['name']}: {lines[0][2:]}")
                if info.get("sideways", 0) > 0:
                    md.append(f"- SIDEWAYS SCROLL: {info['sideways']} px wider than the viewport")
                if theme == s["themes"][0] and info.get("outline"):
                    md.append("\n```\n" + info["outline"] + "\n```")
                md.append("")
        browser.close()
    contact_sheets(shots, out, a.width)
    took = time.time() - start
    head = [f"# UI atlas\n", f"{dt.datetime.now():%Y-%m-%d %H:%M}, {a.url}, width {a.width}, {len(shots)} states, "
            f"{len(failed)} failed, {took:.0f}s. Sheets: `sheets/NN.png` (6 states each, top ~1000 px of each shot, or the open sheet/dialog/menu).\n",
            "Back: " + (", ".join(f"{n} {k}" for k, n in sorted(back_counts.items())) or "none") + "\n",
            f"Failed: {', '.join(failed) or 'none'}\n"]
    if known.fixed:
        head.append(f"Bigtext fixed: remove from the known list: {', '.join(known.fixed)}\n")
    (out / "index.md").write_text("\n".join(head + md))
    print(f"{len(shots)} states, {len(failed)} failed, {took:.0f}s shots, {time.time() - t0:.0f}s total -> {out}/index.md")


if __name__ == "__main__":
    main()
