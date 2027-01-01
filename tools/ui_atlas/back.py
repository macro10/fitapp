"""Back checks for the UI atlas (atlas.py runs them; flows live in screens.py as a state's `back=[...]`).

A page flow arrives the way a user does (tap from the parent), scrolls, marks the screen, opens a child and goes
back: the same screen (URL and h1), the same scroll (+-4 px), no overlay, no skeletons, and the same history entry
(React Router's history.state.idx), so no entry was added or left.
Overlay states (sheet, dialog, menu) are only checked to close (Escape) and leave the page as it was, until the
overlay rules of ticket 05 land. A flow with `xfail="07: ..."` is a known failure fixed by that ticket: the run stays green.

Flow steps: ("goto", path), ("tap", "label regex" | "css:selector"), ("fill", text) into the search box,
a "point:css:selector" label taps the middle of that element with the mouse, whatever lies there (a stretched link's surface),
("scroll", px), ("mark", name) = the screen to come back to (taken again at the next tap, after the target is scrolled
into view), ("back", mark) = history back, then judge, ("tapback", label, mark) = tap an in-app Back, then judge
the same way, ("same", mark) = judge where we are now, without scroll or history entry (a Done that replaces),
("at", "path regex") = we must be on a matching path now, ("backnot", "path regex") = history back must leave to
about:blank or a screen whose path does not match (a redirect that replaced: logout, summary Done).
A flow that scrolls right before a judged mark goes once more from the bottom of that page (at_bottom), freshly loaded in
its own tab, so nothing the flow loaded before hides a page that is short while the scroll is restored. A page that hardly
scrolls gets a shorter window. It is a result of its own ("<flow>, at the bottom"), with its own known failure: `xfail_bottom="..."`.
`via` = the routes the flow passes through besides the state's own (affected.py: --changed picks the state for them).
"""
import re

OVERLAY_ROLES = ("dialog", "alertdialog", "menu", "listbox")
OVER = ", ".join(f"[role={r}]:visible" for r in OVERLAY_ROLES)
SKELETON = ".animate-pulse:visible, [aria-busy=true]:visible"
ROLES = ("link", "button", "menuitem", "tab")
STEPS = ("goto", "tap", "tap?", "tapback", "fill", "scroll", "mark", "back", "same", "at", "backnot")
FAILING = ("fail", "xpass")  # statuses that fail the run
TOLERANCE = 4  # px that back may land off the mark; a mark no deeper than this proves nothing about scroll
SHORT_WINDOWS = (600, 500, 400)  # px high, for the run at the bottom: the first in which the page scrolls enough
MIN_SCROLL = 50  # px; a page that scrolls less gets a shorter window


def judge_page(mark, now):
    """[] when `now` is the page of `mark` (URL and h1)."""
    if (now["url"], now["h1"]) == (mark["url"], mark["h1"]):
        return []
    return [f"at {now['url']} ('{now['h1']}'), expected {mark['url']} ('{mark['h1']}')"]


def judge(mark, now, scroll=True, history=True):
    """What is wrong with `now` (where back landed) against `mark` (the screen we left); [] = pass."""
    probs = judge_page(mark, now)
    if not probs and scroll and abs(now["y"] - mark["y"]) > TOLERANCE:
        probs.append(f"scroll {now['y']}, was {mark['y']} (+-{TOLERANCE})")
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


def scrolled_marks(steps):
    """{mark: its index} of the marks a flow means to take on a scrolled page (a scroll step right before)."""
    return {s[1]: i for i, s in enumerate(steps) if i and s[0] == "mark" and steps[i - 1][0] == "scroll"}


def compared_marks(steps):
    """The marks whose scroll is compared: `same` checks the page only."""
    return {s[-1] for s in steps if s[0] in ("back", "tapback")}


def results(flow, probs):
    """[(name, status, index text)] of a flow that ran: the flow itself, then its run at the bottom if it had one."""
    marks, low = flow.pop("marks", {}), flow.pop("bottom", None)
    status, text = verdict(probs, flow["xfail"])
    compared = compared_marks(flow["steps"])
    flat = [marks[n] for n in scrolled_marks(flow["steps"]) if n in marks and n in compared and marks[n]["y"] <= TOLERANCE]
    if flat and status == "pass":
        why = "tap target at the top" if any(m["max"] > TOLERANCE for m in flat) else "page fits"
        status, text = "not-tested", f"scroll not tested ({why})"
    if marks:
        text += "; marked " + ", ".join(
            f"{n} {m['y']}" + ("" if n in compared else " (scroll not compared)") for n, m in marks.items())
    out = [(flow["name"], status, text)]
    if low:
        status, text = verdict(low["probs"], flow.get("xfail_bottom"))
        if low["y"] <= TOLERANCE and not low["probs"]:
            status, text = "not-tested", "scroll not tested (page fits)"
        window = f" (window {low['window']} px high)" if low["window"] else ""
        out.append((flow["name"] + ", at the bottom", status, f"{text}; marked {low['mark']} {low['y']}{window}"))
    return out


def is_overlay(state):
    expect = state.get("expect") or ""
    roles = [e.rpartition(":")[0] for e in ([expect] if isinstance(expect, str) else expect)]
    return any(role in OVERLAY_ROLES + ("menuitem", "option") for role in roles)  # a menu's item / a listbox's option = that overlay is open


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
    if flow.get("xfail_bottom") and not compared_marks(flow["steps"]) & scrolled_marks(flow["steps"]).keys():
        raise ValueError(f"{flow['name']}: xfail_bottom, but no scrolled mark is judged")


# --- running (Playwright page) ---
def snap(page):
    h1 = page.locator("h1")
    return {"url": page.evaluate("location.pathname + location.search"), "y": page.evaluate("Math.round(scrollY)"),
            "max": page.evaluate("Math.max(0, document.documentElement.scrollHeight - innerHeight)"),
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
    label = label.removeprefix("point:")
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


def judge_back(page, mark):
    most = skeletons(page)
    page.wait_for_timeout(500)
    return judge(mark, {**snap(page), "skeletons": most})


def scroll_to_bottom(page):
    page.evaluate("scrollTo(0, document.documentElement.scrollHeight)")
    settle_scroll(page)


def loaded(page):
    """Wait until a freshly opened page has its answers and shows no placeholders."""
    page.wait_for_load_state("networkidle", timeout=8000)
    page.wait_for_function("!document.querySelector('.animate-pulse, [aria-busy=true]')", timeout=4000)


def at_bottom(page, name, mark, steps):
    """Go through `steps` (from the mark to its back) from the bottom of the page we are on, in a new tab: the app keeps
    answers in memory, so there only what this one visit loads is kept. The flow's own tab stays as it is.
    An error, or a tab that lands on another page than `mark`, is a step error: xfail_bottom never covers it."""
    low = {"mark": name, "y": 0, "max": 0, "window": None, "probs": []}
    tab = page.context.new_page()
    try:
        tab.goto(page.url)
        loaded(tab)
        wrong = judge_page(mark, snap(tab))
        low["probs"] = ([f"step at the bottom, new tab: {p}" for p in wrong]
                        or [f"back to {name}: {p}" for p in lap(tab, steps, low)])
    except Exception as e:
        low["probs"] = [f"step at the bottom: {type(e).__name__}: {str(e).splitlines()[0][:120]}"]
    finally:
        tab.close()
    return low


def lap(page, steps, low):
    """Problems of one lap from the bottom; the mark and the window it needed go to `low`. Taps are DOM clicks: a real
    tap would first scroll its target into view."""
    size, url = page.viewport_size, page.url
    scroll_to_bottom(page)
    for height in SHORT_WINDOWS:
        if snap(page)["max"] >= MIN_SCROLL:
            break
        if height < size["height"]:
            low["window"] = height
            page.set_viewport_size({**size, "height": height})
            scroll_to_bottom(page)
    mark = snap(page)
    low.update(y=mark["y"], max=mark["max"])
    if mark["y"] <= TOLERANCE:
        return []
    for step in steps:
        if step[0] in ("tap", "tapback"):
            point = step[1].startswith("point:")  # the real tap was in the flow itself; here only its link is needed
            locate(page, step[1]).evaluate("e => e.closest('li').querySelector('.surface-link').click()" if point else "e => e.click()")
        if step[0] == "tap":
            page.wait_for_url(lambda now: now != url, timeout=4000)
            page.wait_for_timeout(300)
        elif step[0] == "scroll":
            page.evaluate(f"scrollTo(0, {step[1]})")
            page.wait_for_timeout(100)
        elif step[0] == "back":
            page.go_back(timeout=4000)
    return judge_back(page, mark)


def run_flow(page, flow):
    """Problems of one flow ([] = pass). Ids of workouts it created (summary URLs) go to flow['created'], the marks and
    the run at the bottom to flow['marks'] and flow['bottom'] (for results())."""
    marks, pending, probs = {}, None, []
    flow["marks"], deep = marks, scrolled_marks(flow["steps"])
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
                if arg.startswith("point:"):  # no click(): it refuses a target that something else lies over
                    box = target.bounding_box()
                    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
                else:
                    target.click(timeout=4000)
                if kind == "tapback":
                    probs += [f"{arg} to {step[2]}: {p}" for p in judge_back(page, marks[step[2]])]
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
                probs += [f"back to {arg}: {p}" for p in judge_back(page, marks[arg])]
            elif kind == "at":
                probs += judge_at(page.url, arg)
            elif kind == "backnot":
                page.go_back(timeout=4000)
                page.wait_for_timeout(900)  # let a guard's redirect run
                probs += [f"back: {p}" for p in judge_not(page.url, arg)]
            elif kind == "same":
                probs += [f"{arg}: {p}" for p in judge(marks[arg], snap(page), scroll=False, history=False)]
            if kind in ("back", "tapback") and step[-1] in deep and snap(page)["url"] == marks[step[-1]]["url"]:
                start = deep.pop(step[-1])  # once per mark
                flow["bottom"] = at_bottom(page, step[-1], marks[step[-1]], flow["steps"][start + 1:i + 1])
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
