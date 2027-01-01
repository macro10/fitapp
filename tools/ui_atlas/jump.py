"""Jump check (loop-checks spec A1): data that arrives late must not move content the user already sees.

check(page, path) opens a page with every GET under /api/ held back, lets the answers in one endpoint at a time in a
fixed order, and compares where things are before and after each. verdict() turns the jumps into a result.
"""
import json
import re
import time
import urllib.parse

LIMIT = 4  # px a visible element may move
SHELL = ("/api/profile/",)  # what the app shell loads for every screen answers first, the rest by path
LATE = 1000  # ms the page's clock moves on before and after every answer, so that its timers run out (the longest: 800 ms)
ROUNDS = 4  # at most this often, as long as the page still changes
POLL = 25  # ms between two looks at the page; it is at rest after QUIET looks that change nothing
QUIET = 2
PLACEHOLDER = re.compile(r"^loading\b.*(…|\.\.\.)$", re.I)  # "Loading…": replaced by the content, like a skeleton
MAX_ANSWERS = 40  # endpoints let in one by one; a page that asks for more fails, with what was not judged

# Known jumps of today's app: (page_name, endpoint, an element that moves) -> (px measured, + is down; what moves; its own
# room in px, only when the distance depends on data). Any other element, direction or endpoint still fails, and so does
# a distance more than the room off; an entry whose jump is gone is reported so it can be removed.
ROOM = 10  # px
EXPECTED = {
    ("Progress", "/api/habit-goal/", "Last 7 days"):
        (55, "slow answer: the Weekly goal card pushes the Areas card down"),
    ("Progress", "/api/strength-goals/", "Last 7 days"):
        (82, "slow answer: the Strength goals card grows and pushes the Areas card down"),
    ("Progress", "/api/strength-goals/reached/", "Last 7 days"):
        (45, "slow answer: the Reached strength goals row pushes the Areas card down"),
    ("Progress - API error", "/api/habit-goal/", "Last 7 days"):
        (55, "slow answer: the Weekly goal card pushes the Areas card down"),
    ("Progress - API error", "/api/strength-goals/", "Last 7 days"):
        (82, "slow answer: the Strength goals card grows and pushes the Areas card down"),
    ("Progress - API error", "/api/strength-goals/reached/", "Last 7 days"):
        (45, "slow answer: the Reached strength goals row pushes the Areas card down"),
    ("Feed", "/api/friends/", "Iron Crew"):
        (178, "a friend request card appears above the feed"),
    ("Feed - API error", "/api/friends/", "Iron Crew"):
        (178, "a friend request card appears above the feed"),
    ("Feed - start a crew", "/api/friends/", "Train as a crew"):
        (178, "a friend request card appears above the feed; rebuilt in social-feed 04"),
    ("Feed - crew invitation", "/api/friends/", "sam invited you to Morning Lifters"):
        (178, "a friend request card appears above the feed; rebuilt in social-feed 04"),
    ("Manage friends", "/api/friends/", "Iron Crew"):
        (110, "the Requests section appears above Crews"),
    ("Own workout in feed (comments)", "/api/feed/workouts/:id/comments/", "Write a comment"):
        (255, "comments push the comment box down", 40),  # as many as the workout has
    ("Friend workout", "/api/feed/workouts/:id/comments/", "Strong!"):
        (49, "comments push the quick answers and box down"),
    ("Logger - draft", "/api/exercises/", "Add exercise"):
        (8, "the exercise row grows when its name arrives"),
    ("Logger - exercise screen (first time)", "/api/exercises/", "Add exercise"):
        (8, "the exercise row grows when its name arrives"),
    ("Logger - live PR", "/api/exercises/", "Add exercise"):
        (8, "the exercise row grows when its name arrives"),
    ("Exercise selector", "/api/workouts/:id/", "All A–Z"):
        (326, "the Recent section appears above All A–Z"),
    ("New goal", "/api/workouts/:id/", "All A–Z"):
        (326, "the Recent section appears above All A–Z"),
    ("Workout view - glance error", "/api/workouts/:id/glance/", "Barbell Bench Press - Medium Grip"):
        (-216, "accepted: the glance card leaves when it fails"),
    ("Exercise detail - cardio", "/api/exercises/", "Exercise"):
        (-10, "the title moves up when the name and group arrive"),
}

# Everything with text of its own and every control, with its top. `seen`: at least 8 px of it is on the screen, not
# under the bottom bar. Running transitions and slide-ins are ended first. Left out: skeletons, hidden and sr-only things, svg text, wheel pickers, the page behind a sheet.
LOOK_JS = r"""
() => {
  for (const a of document.getAnimations()) if (a.effect?.getComputedTiming().endTime < Infinity) a.finish();
  const ids = (window.__jumpIds ||= { map: new WeakMap(), next: 1 });
  const controls = 'button, a[href], input, select, textarea, [role=button], [role=switch], [role=tab]';
  const skip = 'svg, script, style, .animate-pulse, [data-aria-hidden=true], [inert], [data-rwp-wrapper], [data-rwp]';
  let fold = innerHeight;
  for (let e = document.elementFromPoint(innerWidth / 2, innerHeight - 2); e; e = e.parentElement) {
    const r = e.getBoundingClientRect();
    if (getComputedStyle(e).position === 'fixed' && r.height < innerHeight / 2) fold = Math.min(fold, r.top);
  }
  const out = [];
  for (const el of document.body.querySelectorAll('*')) {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && /[\p{L}\p{N}]/u.test(n.textContent));
    if (!own && !el.matches(controls)) continue;
    if (el.closest(skip) || !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    if (!ids.map.has(el)) ids.map.set(el, ids.next++);
    const name = (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
    out.push({ id: ids.map.get(el), name, top: Math.round(r.top),
               seen: r.bottom >= Math.min(8, r.height) && r.top + Math.min(8, r.height) <= fold });
  }
  return out;
}
"""


def endpoint(path):
    """The path with ids and dates as :id: requests that differ only there answer together."""
    return re.sub(r"/\d[\d-]*(?=/|$)", "/:id", path)


def next_answer(paths):
    """The endpoint to let in next."""
    return min(map(endpoint, paths), key=lambda p: (p not in SHELL, p))


def moved(before, after):
    """{id: (name, px down)} of what was visible before, is still in the page and moved more than LIMIT. An element that was
    built again counts as the same one when its text is unique on both sides. A "Loading…" line is no content."""
    by_id = {i["id"]: i for i in after}

    def only(items):
        names = [i["name"] for i in items]
        return {i["name"]: i for i in items if names.count(i["name"]) == 1}
    old, new = only(before), only(after)
    out = {}
    for i in before:
        now = by_id.get(i["id"]) or (new.get(i["name"]) if i["name"] in old else None)
        if i["seen"] and not PLACEHOLDER.match(i["name"]) and now and abs(now["top"] - i["top"]) > LIMIT:
            out[i["id"]] = (i["name"], now["top"] - i["top"])
    return out


def problems_of(answer, jumps):
    """One problem per distance, the largest first: what one block pushes moves equally far, up to LIMIT."""
    groups = []
    for name, px in jumps:
        group = next((g for g in groups if g["px"] * px > 0 and abs(g["px"] - px) <= LIMIT), None)
        if group:
            group["names"].append(name)
        else:
            groups.append({"answer": answer, "px": px, "names": [name]})
    for g in groups:
        more = f" (+{len(g['names']) - 1} more)" if len(g["names"]) > 1 else ""
        g["text"] = f"\"{g['names'][0]}\" moved {'down' if g['px'] > 0 else 'up'} {abs(g['px'])} px when {answer} answered{more}"
    return sorted(groups, key=lambda g: -abs(g["px"]))


def verdict(name, problems, expected=None, unjudged=(), like=None):
    """(status, index text) of a page: pass | fail | expected-fail | xpass (an expected jump that is gone).
    `like`: a page whose expected jumps are fine here too; only that page reports them when they are gone."""
    expected = EXPECTED if expected is None else expected
    own, borrowed = ({(answer, element): v for (page, answer, element), v in expected.items() if page == p} for p in (name, like))
    known = {**borrowed, **own}

    def entry(p):
        return next((k for k, (px, _, *room) in known.items() if k[0] == p["answer"] and k[1] in p["names"]
                     and px * p["px"] > 0 and abs(p["px"] - px) <= (room[0] if room else ROOM)), None)
    found = [(p, entry(p)) for p in problems]
    new = [p["text"] for p, k in found if k is None]
    if unjudged:
        new.append(f"not judged, more than {MAX_ANSWERS} answers: {', '.join(unjudged)}")
    seen = {k for _, k in found}
    gone = [f"expected jump is gone or different, update EXPECTED in jump.py: '{name}', \"{element}\" after {answer}"
            for answer, element in own if (answer, element) not in seen and answer not in unjudged]
    if new or gone:
        return "fail" if new else "xpass", "FAIL: " + "; ".join(new + gone)
    if found:
        return "expected-fail", "; ".join(f"expected-fail ({known[k][1]}): {p['text']}" for p, k in found)
    return "pass", "pass"


def same_setting(state, other):
    """Whether two states open their pages as the same user with the same data and mocks."""
    return all(state.get(k) == other.get(k) for k in ("user", "draft", "storage", "mock"))


def page_name(state, states):
    """The first state in `states` that opens the same page: the check opens the page without the state's steps, so
    states that differ only in their steps share one check and one EXPECTED name."""
    def key(s):
        return json.dumps([s.get(k) for k in ("path", "user", "draft", "storage", "nav_state", "mock")], sort_keys=True)
    return next(s["name"] for s in states if key(s) == key(state))


class Hold:
    """Holds the page's GETs under /api/ until release(); knows what else is still loading."""

    def __init__(self, page):
        self.page, self.held, self.loading = page, [], set()
        self.kept = []
        page.on("request", lambda request: self.loading.add(request))
        page.on("requestfinished", lambda request: self.loading.discard(request))
        page.on("requestfailed", lambda request: self.loading.discard(request))
        page.route(re.compile(r"^https?://[^/]+/api/"), self.keep)  # after the mocks: runs first, they answer on release

    def keep(self, route):
        if route.request.method == "GET":
            self.held.append(route)
            self.kept.append(route)
        else:
            route.fallback()

    def paths(self):
        self.held = [r for r in self.held if r.request in self.loading]  # the page gave up the others
        return [urllib.parse.urlsplit(r.request.url).path for r in self.held]

    def busy(self):
        return len(self.loading) > len(self.paths())

    def release(self, answer):
        go = [r for path, r in zip(self.paths(), self.held) if endpoint(path) == answer]
        self.held = [r for r in self.held if r not in go]
        self.kept = [r for r in self.kept if r not in go]
        for route in go:
            route.fallback()

    def close(self):
        """Drops what was never let in; Playwright complains about routes left open when the page closes."""
        from playwright.sync_api import Error  # here: the judging needs no Playwright
        for route in self.kept:
            try:
                route.abort()
            except Error:  # the page gave this request up itself
                pass


def at_rest(page, hold, last=None, quiet=QUIET, timeout=8):
    """(what is on the page, number of held requests) once nothing else loads and nothing moves any more. `last` = the
    look before."""
    same, end = 0, time.time() + timeout
    while time.time() < end:
        page.wait_for_timeout(POLL)
        if hold.busy():
            last, same = None, 0
            continue
        now = (page.evaluate(LOOK_JS), len(hold.paths()))
        same = same + 1 if now == last else 0
        last = now
        if same == quiet:
            return now
    raise AssertionError("the page did not come to rest")


def settle(page, hold):
    """What is on the page each time it is at rest: at once, then with its clock moved on so that its timers run out,
    until that changes nothing (at most ROUNDS)."""
    def places(look):
        return [(i["id"], i["top"]) for i in look[0]]
    looks = [at_rest(page, hold, quiet=1)]
    for _ in range(ROUNDS):
        page.clock.fast_forward(LATE)
        looks.append(at_rest(page, hold, looks[-1]))
        if places(looks[-1]) == places(looks[-2]):
            break
    return [items for items, _ in looks]


def check(page, path, judged=()):
    """{answers: endpoints let in, problems: problems_of() each, unjudged: endpoints not let in, redirect: path or None}
    of the page at `path`. A redirect to one of the `judged` paths is not judged again."""
    hold = Hold(page)
    try:
        page.clock.install()
        page.goto(path, wait_until="load", timeout=20000)
        now = settle(page, hold)[-1]
        url = urllib.parse.urlsplit(page.url)
        landed = url.path + (f"?{url.query}" if url.query else "")
        redirect = landed if url.path != urllib.parse.urlsplit(path).path else None
        if redirect in judged:
            return {"answers": 0, "problems": [], "unjudged": [], "redirect": redirect}
        return {**let_in(page, hold, now), "redirect": redirect}
    finally:
        hold.close()


def let_in(page, hold, now):
    """Lets the answers in one endpoint at a time and compares the page before and after each."""
    def screen():
        return urllib.parse.urlsplit(page.url).path  # another query is still the same screen
    problems, answers = [], 0
    while hold.paths() and answers < MAX_ANSWERS:
        answer, path = next_answer(hold.paths()), screen()
        hold.release(answer)
        looks = settle(page, hold)
        answers += 1
        if screen() == path:
            jumps = {}
            for look in reversed(looks):  # where it ends counts; a push that was undone counts too
                jumps = {**moved(now, look), **jumps}  # per element: several can have the same text
            problems += problems_of(answer, list(jumps.values()))
        now = looks[-1]
    return {"answers": answers, "problems": problems, "unjudged": sorted(set(map(endpoint, hold.paths())))}
