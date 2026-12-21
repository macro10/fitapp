"""Back checks for the UI atlas (atlas.py runs them; flows live in screens.py as a state's `back=[...]`).

A page flow arrives the way a user does (tap from the parent), scrolls, marks the screen, opens a child and goes
back: the same screen (URL and h1), the same scroll (+-4 px), no overlay, no skeletons, and the same history entry
(React Router's history.state.idx), so no entry was added or left.
Overlay states (sheet, dialog, menu) are only checked to close (Escape) and leave the page as it was, until the
overlay rules of ticket 05 land. A flow with `xfail="07: ..."` is a known failure fixed by that ticket: the run stays green.

Flow steps: ("goto", path), ("tap", "label regex" | "css:selector"), ("fill", text) into the search box,
("scroll", px), ("mark", name) = the screen to come back to (taken again at the next tap, after the target is scrolled
into view), ("back", mark) = history back, then judge, ("tapback", label, mark) = tap an in-app Back, then judge
the same way, ("same", mark) = judge where we are now, without scroll or history entry (a Done that replaces),
("at", "path regex") = we must be on a matching path now, ("backnot", "path regex") = history back must leave to
about:blank or a screen whose path does not match (a redirect that replaced: logout, summary Done).
`via` = the routes the flow passes through besides the state's own (affected.py: --changed picks the state for them).
"""
import re

OVERLAY_ROLES = ("dialog", "alertdialog", "menu", "listbox")
OVER = ", ".join(f"[role={r}]:visible" for r in OVERLAY_ROLES)
SKELETON = ".animate-pulse:visible, [aria-busy=true]:visible"
ROLES = ("link", "button", "menuitem", "tab")
STEPS = ("goto", "tap", "tap?", "tapback", "fill", "scroll", "mark", "back", "same", "at", "backnot")
FAILING = ("fail", "xpass")  # statuses that fail the run


def judge(mark, now, scroll=True, history=True):
    """What is wrong with `now` (where back landed) against `mark` (the screen we left); [] = pass."""
    probs = []
    if (now["url"], now["h1"]) != (mark["url"], mark["h1"]):
        probs.append(f"at {now['url']} ('{now['h1']}'), expected {mark['url']} ('{mark['h1']}')")
    elif scroll and abs(now["y"] - mark["y"]) > 4:
        probs.append(f"scroll {now['y']}, was {mark['y']} (+-4)")
    if now["overlay"]:
        probs.append("overlay still open")
    if now.get("skeletons"):
        probs.append(f"{now['skeletons']} skeletons after back")
    if history and mark.get("idx") is not None and now.get("idx") != mark["idx"]:
        probs.append(f"on history entry {now.get('idx')}, expected {mark['idx']} (an entry was added or left)")
    return probs


def path_of(url):
    return "about:blank" if url in ("", "about:blank") else re.sub(r"^[a-z]+://[^/]*", "", url) or "/"


def judge_at(url, want):
    """("at", regex): [] when the current path matches."""
    path = path_of(url)
    return [] if re.search(want, path) else [f"at {path}, expected a path matching {want}"]


def judge_not(url, forbid):
    """("backnot", regex): back passes when it left to about:blank or a path not matching `forbid`."""
    path = path_of(url)
    return [f"landed on {path} (matches {forbid})"] if path != "about:blank" and re.search(forbid, path) else []


def verdict(probs, xfail):
    """(status, index text): pass | fail | expected-fail | xpass. xfail covers only the judged problem: a step error
    (locator gone, timeout) fails, and an xfail flow that passes is an unexpected pass that fails too."""
    steps = [p for p in probs if p.startswith("step ")]
    if xfail and steps:
        return "fail", f"fail (xfail '{xfail}' covers no step error): " + "; ".join(probs)
    if not probs:
        return ("xpass", f"fail: unexpected pass: remove the xfail ('{xfail}')") if xfail else ("pass", "pass")
    if xfail:
        return "expected-fail", f"expected-fail ({xfail}): {'; '.join(probs)}"
    return "fail", "fail: " + "; ".join(probs)


def is_overlay(state):
    role = (state.get("expect") or "").rpartition(":")[0]
    return role in OVERLAY_ROLES + ("menuitem", "option")  # a menu's item / a listbox's option = that overlay is open


def na_reason(state):
    """Why a state without a back flow or close check has none ('' = no reason given)."""
    if state.get("back_na"):
        return state["back_na"]
    if "API error" in state["name"]:
        return "error state: no child screen"
    return "dev gallery: no child screen" if state["name"].startswith("Dev -") else ""


def check_flow(flow):
    marks, checks = set(), 0
    for step in flow["steps"]:
        if step[0] not in STEPS:
            raise ValueError(f"{flow['name']}: unknown step {step}")
        if step[0] == "mark":
            marks.add(step[1])
        elif step[0] in ("back", "same", "tapback"):
            if step[-1] not in marks or len(step) != (3 if step[0] == "tapback" else 2):
                raise ValueError(f"{flow['name']}: {step} names no earlier mark")
            checks += 1
        elif step[0] in ("backnot", "at"):
            if len(step) != 2:
                raise ValueError(f"{flow['name']}: {step} takes one path regex")
            re.compile(step[1])
            checks += step[0] == "backnot"
    if not checks:
        raise ValueError(f"{flow['name']}: no back or same check")


# --- running (Playwright page) ---
def snap(page):
    h1 = page.locator("h1")
    return {"url": page.evaluate("location.pathname + location.search"), "y": page.evaluate("Math.round(scrollY)"),
            "overlay": page.locator(OVER).count(), "idx": page.evaluate("history.state && history.state.idx"),
            "h1": (h1.first.inner_text(timeout=1000).strip()[:60] if h1.count() else "")}


def skeletons(page, ms=600):  # placeholders right after back: the most seen while polling
    most = 0
    for _ in range(ms // 30):
        most = max(most, page.locator(SKELETON).count())
        page.wait_for_timeout(30)
    return most


def locate(page, label, wait=True):
    """A match for label (role name regex or css:...), waiting up to 8 s for late content unless wait=False."""
    for _ in range(16 if wait else 1):
        loc = _match(page, label)
        if loc.count():
            break
        page.wait_for_timeout(500)
    return _pick(page, loc)


def _match(page, label):
    if label.startswith("css:"):
        loc = page.locator(label[4:])
    else:
        rx = re.compile(label, re.I)
        loc = next((page.get_by_role(r, name=rx) for r in ROLES if page.get_by_role(r, name=rx).count()),
                   page.get_by_text(rx))
    return loc


def _pick(page, loc):
    height = page.viewport_size["height"]
    for i in range(min(loc.count(), 30)):  # prefer one already on screen, so the tap doesn't scroll the page
        box = loc.nth(i).bounding_box()
        if box and box["y"] >= 0 and box["y"] + min(box["height"], 44) <= height:
            return loc.nth(i)
    return next((loc.nth(i) for i in range(min(loc.count(), 30)) if loc.nth(i).is_visible()), loc.first)


def settle_scroll(page, ms=1500):
    """Wait until scrollY stops changing (two equal reads 100 ms apart), at most `ms`."""
    if not hasattr(page, "evaluate"):  # unit-test fakes
        return
    last = None
    for _ in range(ms // 100):
        y = page.evaluate("Math.round(scrollY)")
        if y == last:
            return
        last = y
        page.wait_for_timeout(100)


UNCOVER = """e => {
  const r = e.getBoundingClientRect();
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  if (!top || !(e === top || e.contains(top) || top.contains(e))) e.scrollIntoView({ block: "center" });
}"""


def uncover(target):
    """A user scrolls a tap target out from under fixed bars before tapping; Playwright would do it inside click."""
    if hasattr(target, "evaluate"):  # unit-test fakes have none
        target.evaluate(UNCOVER)


def run_flow(page, flow):
    """Problems of one flow ([] = pass). Ids of workouts it created (summary URLs) go to flow['created']."""
    marks, pending, probs = {}, None, []
    for i, step in enumerate(flow["steps"]):
        kind, arg = step[0], (step[1] if len(step) > 1 else None)
        skipped = False
        try:
            if kind == "goto":
                page.goto(arg)
                try:
                    page.wait_for_load_state("networkidle", timeout=6000)
                except Exception:
                    pass
                page.wait_for_timeout(600)
            elif kind in ("tap", "tap?", "tapback"):  # tap? = only if there (a confirm that may not show)
                target = locate(page, arg, wait=kind == "tap")
                if kind == "tap?" and not target.count():
                    skipped = True  # a skipped optional tap keeps the pending mark for the next real tap
                    continue
                target.scroll_into_view_if_needed(timeout=4000)
                uncover(target)  # else click scrolls again (to get out from under the bottom nav) after the mark
                settle_scroll(page)  # smooth scrolling: mark where the page stops, not mid-scroll
                if pending:
                    marks[pending] = snap(page)
                target.click(timeout=4000)
                if kind == "tapback":
                    most = skeletons(page)
                    page.wait_for_timeout(500)
                    probs += [f"{arg} to {step[2]}: {p}" for p in judge(marks[step[2]], {**snap(page), "skeletons": most})]
                else:
                    page.wait_for_timeout(900)
            elif kind == "fill":
                page.locator("input[type=search], input[placeholder*=earch i]").first.fill(arg)
                page.wait_for_timeout(600)
            elif kind == "scroll":
                page.evaluate(f"scrollTo(0, {arg})")
                page.wait_for_timeout(400)
            elif kind == "mark":
                marks[arg] = snap(page)
            elif kind == "back":
                page.go_back(timeout=4000)
                most = skeletons(page)
                page.wait_for_timeout(500)
                probs += [f"back to {arg}: {p}" for p in judge(marks[arg], {**snap(page), "skeletons": most})]
            elif kind == "at":
                probs += judge_at(page.url, arg)
            elif kind == "backnot":
                page.go_back(timeout=4000)
                page.wait_for_timeout(900)  # let a guard's redirect run
                probs += [f"back: {p}" for p in judge_not(page.url, arg)]
            elif kind == "same":
                probs += [f"{arg}: {p}" for p in judge(marks[arg], snap(page), scroll=False, history=False)]
        except Exception as e:
            probs.append(f"step {i + 1} {kind} '{arg}': {type(e).__name__}: {str(e).splitlines()[0][:120]}")
            break
        finally:
            pending = arg if kind == "mark" else (pending if skipped else None)
            hit = re.search(r"/workouts/(\d+)/summary", page.url)
            if hit:
                flow.setdefault("created", set()).add(int(hit.group(1)))
    return probs


def overlay_closes(page):
    """An open sheet/dialog/menu closes on Escape and the page behind is as it was."""
    before = snap(page)
    page.keyboard.press("Escape")
    page.wait_for_timeout(500)
    after = snap(page)
    probs = []
    if before["overlay"] and after["overlay"] >= before["overlay"]:
        probs.append("overlay did not close on Escape")
    if after["url"] != before["url"]:
        probs.append(f"closing moved to {after['url']}")
    if not after["h1"] and not page.locator("main").count():
        probs.append("page behind is empty")
    return probs
