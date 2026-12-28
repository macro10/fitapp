"""Tap check (tap.py): which elements are tapped, what counts as a tap that worked, back after it. Run: pytest tools/ui_atlas"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import affected  # noqa: E402
import tap  # noqa: E402

MARK = {"url": "/analytics", "h1": "Progress", "y": 300, "overlay": 0, "idx": 2}


def c(name, role="link"):
    return {"i": 0, "role": role, "name": name}


def test_rows_differing_only_in_numbers_are_tapped_once():
    picked, *_ = tap.pick([c("Week of Dec 8"), c("Week of Dec 15"), c("Chest Workout"), c("Week of Dec 8", "button")])
    assert [(p["role"], p["name"]) for p in picked] == [("link", "Week of Dec 8"), ("link", "Chest Workout"),
                                                       ("button", "Week of Dec 8")]


def test_at_most_limit_per_state_and_the_rest_are_listed():
    picked, _, capped = tap.pick([c(f"Exercise {chr(65 + i)}") for i in range(20)])
    assert len(picked) == tap.LIMIT == 8
    assert capped == [f"Exercise {chr(65 + i)}" for i in range(8, 20)]
    assert tap.summary(8, [], (), capped[:2]) == "tap: pass 8 (not tapped: 2: Exercise I, Exercise J)"


def test_destructive_names_are_never_tapped():
    picked, skipped, _ = tap.pick([c("Delete workout", "button"), c("Remove friend"), c("Leave"), c("Log out", "button"),
                                c("Reset link", "button"), c("Logout"), c("Body weight")])
    assert [p["name"] for p in picked] == ["Body weight"]
    assert len(skipped) == 6


def test_words_containing_a_destructive_word_are_tapped():
    picked, *_ = tap.pick([c("Resetting goals"), c("Removed")])
    assert len(picked) == 2


def test_outcome_page_overlay_action_or_nothing():
    assert tap.outcome(MARK, {**MARK, "url": "/goals/3"}, False) == "page"
    assert tap.outcome(MARK, {**MARK, "overlay": 1}, True) == "overlay"
    assert tap.outcome(MARK, MARK, True) == "action"
    assert tap.outcome(MARK, MARK, False) is None


def test_back_to_the_same_screen_and_scroll_passes():
    assert tap.back_problems(MARK, {**MARK, "y": 302}) == []


def test_back_to_another_scroll_fails():
    assert tap.back_problems(MARK, {**MARK, "y": 0}) == ["scroll 0, was 300 (+-4)"]


def test_in_a_sheet_state_back_must_show_the_sheet_again():
    sheet = {**MARK, "overlay": 1}
    assert tap.back_problems(sheet, sheet) == []
    assert tap.back_problems(sheet, {**sheet, "overlay": 0}) == ["its sheet/dialog is gone after back"]
    assert tap.back_problems(sheet, {**sheet, "overlay": 2}) == ["overlay still open"]


def test_stray_onclick_names_the_element():
    assert tap.stray_problems([{"tag": "div", "name": "Bench Press", "cls": "p-4"}]) == [
        "Bench Press: onClick on a <div>, not a button/link/LinkCard/LinkRow"]


def test_strays_in_overlays_backdrops_and_charts_are_exempt():
    base = {"tag": "div", "name": "x", "cls": "p-4", "overlay": False, "chart": False, "backdrop": False}
    assert tap.stray_problems([{**base, "overlay": True}]) == []
    assert tap.stray_problems([{**base, "backdrop": True}]) == []
    assert tap.stray_problems([{**base, "chart": True}]) == []
    assert len(tap.stray_problems([base])) == 1


def test_backdrop_is_a_fixed_inset_0_class():
    assert tap.is_backdrop("fixed inset-0 z-50 bg-black/60")
    assert not tap.is_backdrop("fixed bottom-0 inset-x-0")
    assert not tap.is_backdrop("relative inset-0")


def test_a_replace_navigation_keeps_history_entry_and_length():
    assert tap.replaced({**MARK, "len": 3}, {**MARK, "url": "/", "len": 3})
    assert not tap.replaced({**MARK, "len": 3}, {**MARK, "url": "/", "idx": 3, "len": 4})
    assert not tap.replaced({**MARK, "len": 3}, {**MARK, "url": "/", "len": 4})


def test_summary_line():
    assert tap.summary(3, []) == "tap: pass 3"
    assert tap.summary(2, ["Squat: tap did nothing"], ["Delete"]) == \
        "tap: pass 2 | fail: Squat: tap did nothing (skipped: Delete)"


def test_changed_includes_uncommitted_work(monkeypatch):
    calls = []

    def git(*args):
        calls.append(args)
        return {("diff", "--name-only", "A..B"): "x.jsx\n", ("diff", "--name-only", "HEAD"): "y.jsx\n",
                ("ls-files", "--others", "--exclude-standard"): "new.jsx\n"}[args]
    monkeypatch.setattr(affected, "git", git)
    assert affected.changed_paths("A..B") == ["new.jsx", "x.jsx", "y.jsx"]
    assert affected.changed_paths("A..B", worktree=False) == ["x.jsx"]


def test_back_skeletons_count_only_where_an_answer_was_kept():
    assert tap.back_skeletons(3, []) == 3
    assert tap.back_skeletons(3, [("**/api/feed/**", 200)]) == 3
    # a mock can be a body instead of a status (screens.py: an empty list, a dict): an answer like any other
    assert tap.back_skeletons(3, [("**/api/workouts/?summary=1**", [])]) == 3
    assert tap.back_skeletons(3, [("**/api/exercises/*/records/**", {"prs": []})]) == 3
    assert tap.back_skeletons(3, [("**/api/feed/**", 500)]) == 0


def test_tap_and_back_changes_run_all_states():
    assert affected.classify("tools/ui_atlas/tap.py") == affected.ALL
    assert affected.classify("tools/ui_atlas/back.py") == affected.ALL
    assert affected.classify("tools/ui_atlas/README.md") == affected.NONE


def test_only_a_change_caused_by_the_tap_counts():
    b1, b2 = "Rest 0:05\nSquat\nUpdated 3 s ago", "Rest 0:06\nSquat\nUpdated 4 s ago"
    assert not tap.caused_change(b1, b2, "Rest 0:07\nSquat\nUpdated 5 s ago")
    assert tap.caused_change(b1, b2, "Rest 0:07\nSquat\nUpdated 5 s ago\nSet 1 logged")
    assert tap.caused_change("3 Kudos", "3 Kudos", "4 Kudos")
    assert not tap.caused_change("3 Kudos", "3 Kudos", "3 Kudos")


def test_a_press_container_and_its_inner_link_are_one_candidate():
    picked, *_ = tap.pick([{**c("Week of Dec 8", "div"), "outer": True}, c("Week of Dec 8")])
    assert [(p["role"], p["name"]) for p in picked] == [("link", "Week of Dec 8")]


def test_rows_are_named_by_label_link_or_title_not_a_chip():
    assert tap.name_of({"label": "", "link": "", "title": "Chest Workout", "lines": ["PR", "Chest Workout"]}) == \
        "Chest Workout"
    assert tap.name_of({"label": "", "link": "Squat", "title": "Legs", "lines": ["PR"]}) == "Squat"
    assert tap.name_of({"label": "Open Squat", "link": "Squat", "title": "", "lines": []}) == "Open Squat"
    assert tap.name_of({"label": "", "link": "", "title": "", "lines": ["Dec 8", "3 sets"]}) == "Dec 8"


def test_a_stray_is_reported_once_per_page():
    seen = {}
    assert tap.new_strays(seen, "/analytics", ["a", "b"]) == ["a", "b"]
    assert tap.new_strays(seen, "/analytics", ["a", "c"]) == ["c"]
    assert tap.new_strays(seen, "/", ["a"]) == ["a"]


def test_only_overlay_roots_and_recharts_are_exempt_in_the_page_script():
    assert "e.matches(OVERLAY_ROOTS)" in tap.STRAYS and "closest(OVERLAY" not in tap.STRAYS
    assert "closest('.recharts-wrapper')" in tap.STRAYS and "svg" not in tap.STRAYS


def _strays_in(html):
    """Run the page script on plain html; elements with data-click get a React-like onClick prop."""
    sync_api = __import__("pytest").importorskip("playwright.sync_api")
    with sync_api.sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        page.set_content(html)
        page.evaluate("() => document.querySelectorAll('[data-click]').forEach(e => { e.__reactProps$t = { onClick() {} }; })")
        out = page.evaluate(tap.STRAYS, tap.OK_CLICK)
        browser.close()
    return [s["name"] for s in out]


def test_a_tap_aid_around_real_buttons_is_ok_and_a_lone_aid_is_a_stray():
    html = """<svg width="50" height="50" data-click data-tap-aid aria-label="Front"><g role="button" aria-label="Chest">
              <rect width="10" height="10"/></g></svg>
              <div><svg width="50" height="50" data-click data-tap-aid aria-label="Lone"><rect width="10" height="10"/></svg></div>"""
    assert _strays_in(html) == ["Lone"]


def test_a_tap_aid_right_after_a_sibling_that_holds_its_real_buttons_is_ok():
    # e.g. BodyMap's back figure: every group drawn on it is a button on the front figure.
    html = """<div><svg width="50" height="50" data-click data-tap-aid aria-label="Front"><g role="button" aria-label="Legs">
              <rect width="10" height="10"/></g></svg>
              <svg width="50" height="50" data-click data-tap-aid aria-label="Back"><g aria-hidden="true">
              <rect width="10" height="10"/></g></svg></div>
              <div><svg width="50" height="50" data-click data-tap-aid aria-label="Lone"><rect width="10" height="10"/></svg></div>"""
    assert _strays_in(html) == ["Lone"]


def test_a_tap_aid_next_to_its_real_buttons_is_ok():
    # e.g. the How to picture: a tap on it is a shortcut for the picture buttons below it.
    html = """<div><div style="width:50px;height:50px" data-click data-tap-aid aria-label="Picture"></div>
              <div><button>Start</button><button>End</button></div></div>
              <div><div style="width:50px;height:50px" data-click data-tap-aid aria-label="Alone"></div></div>"""
    assert _strays_in(html) == ["Alone"]


def test_the_dev_gallery_shows_skeletons_by_design():
    assert tap.back_skeletons(2, [], "http://localhost:8071/dev/components") == 0
    assert tap.back_skeletons(2, [], "http://localhost:8071/dev/components?x=1#a") == 0
    assert tap.back_skeletons(2, [], "http://localhost:8071/exercises/3") == 2


BUTTON = "<h1>Home</h1><button data-tap='link' onclick=\"this.textContent = 'Done'\">Your week</button>"
FIRST_VISIT_ONLY = "<h1>Home</h1><script>if (!localStorage.seen) document.write(`%s`); localStorage.seen = 1;</script>" % BUTTON


def _run_tap_on(html_of_visit):
    """run_tap on a page served by a small local server; html_of_visit(n) is the page's n-th answer (from 1)."""
    import http.server
    import threading
    sync_api = __import__("pytest").importorskip("playwright.sync_api")
    import atlas
    visits = []

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            page = self.path == "/"
            if page:
                visits.append(1)
            self.send_response(200 if page else 404)
            self.send_header("Content-Type", "text/html")
            self.end_headers()
            if page:
                self.wfile.write(html_of_visit(len(visits)).encode())

        def log_message(self, *args):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_api.sync_playwright() as p:
            browser = p.chromium.launch()
            state = {"name": "Home", "path": "/", "steps": [], "user": None}
            out = atlas.run_tap(browser, f"http://127.0.0.1:{server.server_port}", state, 390, {}, {}, seen={})
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    assert len(visits) == 2  # collected, then opened again for the tap
    return out


def test_each_tap_opens_the_page_as_the_first_time():
    """What the first opening left in localStorage must not hide a target (Home's "Your week" card, opened through /log)."""
    line, failed = _run_tap_on(lambda n: FIRST_VISIT_ONLY)
    assert not failed, line


def test_a_target_that_really_disappears_fails():
    line, failed = _run_tap_on(lambda n: BUTTON if n == 1 else "<h1>Home</h1>")
    assert failed and "Your week: not found in a fresh page" in line
