"""Back checks (atlas.py runs back.py flows): the judging logic, the flows in screens.py, --changed. Run: pytest tools/ui_atlas"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import affected  # noqa: E402
import back  # noqa: E402
from screens import SCREENS  # noqa: E402

MARK = {"url": "/friends", "h1": "Feed", "y": 402, "overlay": 0, "len": 3}


def now(**kw):
    return {**MARK, "skeletons": 0, "len_before": 4, "len": 4, **kw}


def test_same_screen_same_scroll_passes():
    assert back.judge(MARK, now(y=405)) == []


def test_scroll_off_by_more_than_4px_fails():
    assert back.judge(MARK, now(y=2)) == ["scroll 2, was 402 (+-4)"]


def test_other_screen_fails():
    probs = back.judge(MARK, now(url="/", h1="Home"))
    assert "at / ('Home'), expected /friends ('Feed')" in probs


def test_same_url_other_heading_fails():  # e.g. the selector's Templates tab reset to the list
    assert back.judge({**MARK, "h1": "Start from a template"}, now(h1="Add exercise")) \
        == ["at /friends ('Add exercise'), expected /friends ('Start from a template')"]


def test_skeletons_overlay_and_a_different_history_entry_fail():
    mark = {"url": "/a", "h1": "A", "y": 0, "overlay": 0, "idx": 3}
    probs = back.judge(mark, {**mark, "overlay": 1, "skeletons": 2, "idx": 4})
    assert len(probs) == 3 and any("history entry 4" in p for p in probs)
    assert back.judge(mark, {**mark, "idx": 3}) == []


def test_same_skips_the_history_entry_check():  # a Done that replaces to Home is another entry, rightly
    mark = {"url": "/a", "h1": "A", "y": 0, "overlay": 0, "idx": 3}
    assert back.judge(mark, {**mark, "y": 500, "idx": 9}, scroll=False, history=False) == []


def test_same_without_scroll_check():
    assert back.judge(MARK, now(y=0), scroll=False) == []


def test_verdicts():
    assert back.verdict([], None) == ("pass", "pass")
    assert back.verdict(["x"], None) == ("fail", "fail: x")
    assert back.verdict(["x"], "07: Show all kept") == ("expected-fail", "expected-fail (07: Show all kept): x")


def test_xfail_flow_that_passes_is_an_unexpected_pass_that_fails_the_run():
    status, text = back.verdict([], "07: Show all kept")
    assert status == "xpass" and status in back.FAILING
    assert "unexpected pass: remove the xfail" in text


def test_step_error_in_an_xfail_flow_is_a_fail_not_the_known_problem():
    status, text = back.verdict(["back to p: scroll 9, was 1", "step 4 tap 'x': TimeoutError: gone"], "07: y")
    assert status == "fail" and "TimeoutError" in text


def test_header_back_is_judged_with_scroll_and_history():
    flow = next(f for s, f in flows() if f["name"].startswith("Exercise detail: header back"))
    assert ("tapback", "^back$", "w") in flow["steps"]
    import pytest
    with pytest.raises(ValueError):
        back.check_flow({"name": "x", "steps": [("tapback", "^back$", "nope")]})


def test_selector_templates_flow_taps_a_template_not_any_button():
    flow = next(f for s, f in flows() if f["name"].startswith("Exercise selector: Templates"))
    taps = [s[1] for s in flow["steps"] if s[0] == "tap"]
    assert "css:main [role=tabpanel] [aria-label^='Start ']" in taps


def test_every_state_has_a_back_flow_a_close_check_or_a_reason():
    missing = [s["name"] for s in SCREENS if not (s.get("back") or back.is_overlay(s) or back.na_reason(s))]
    assert missing == []
    names = {s["name"]: s for s in SCREENS}
    for n in ("Friend profile - menu", "Workout - more actions", "Home - workout actions menu"):
        assert back.is_overlay(names[n]), n


def test_overlay_states_are_the_sheet_dialog_menu_ones():
    by = {s["name"]: s for s in SCREENS}
    assert back.is_overlay(by["Home - profile sheet"])
    assert back.is_overlay(by["Workout - delete confirm"])
    assert not back.is_overlay(by["Home"])
    assert not back.is_overlay(by["Exercise detail - how to section"])


def flows():
    return [(s, f) for s in SCREENS for f in s.get("back", ())]


def test_flows_are_well_formed():
    assert flows()
    for s, f in flows():
        back.check_flow(f)  # raises on a back/same naming no earlier mark, an unknown step, no check at all


def test_check_flow_rejects_unknown_mark():
    import pytest
    with pytest.raises(ValueError):
        back.check_flow({"name": "x", "steps": [("goto", "/"), ("back", "home")]})


def test_only_known_failure_is_the_templates_tab_for_ticket_06():
    xfail = [(f["name"].lower(), f["xfail"]) for s, f in flows() if f.get("xfail")]
    assert len(xfail) == 1 and "templates" in xfail[0][0] and xfail[0][1] == "06: selector as a route"


def test_a_tap_target_is_uncovered_before_the_mark():
    # Playwright's click scrolls a target out from under the bottom nav AFTER the mark was taken (bn-07 root cause)
    calls = []

    class Target:
        def evaluate(self, js):
            calls.append(js)

    back.uncover(Target())
    back.uncover(object())  # fakes without evaluate: no-op
    assert calls == [back.UNCOVER] and "elementFromPoint" in back.UNCOVER


def test_logger_and_summary_done_flows_exist():
    names = " ".join(f["name"].lower() for s, f in flows())
    assert "logger" in names and "summary done" in names


def test_main_pages_have_a_back_flow():
    have = {s["name"] for s, f in flows()}
    for n in ("Home", "Progress", "Feed", "Friend profile", "Workout", "Exercise detail - strength", "Exercise selector",
              "Recap", "Logger - exercise screen", "Workout summary"):
        assert n in have, n


def test_changed_picks_a_state_whose_flow_passes_a_changed_parent():
    s = next(s for s, f in flows() if "/friends" in f.get("via", ()) and s["route"] != "/friends")
    assert s["name"] in affected.select(SCREENS, ["frontend/src/components/friends/FeedPage.jsx"])


def test_skipped_optional_tap_keeps_the_mark_pending_for_the_next_real_tap(monkeypatch):
    class Target:
        def __init__(self, n):
            self.n = n

        def count(self):
            return self.n

        def scroll_into_view_if_needed(self, timeout):
            pass

        def click(self, timeout):
            pass

    class Page:
        url = "http://x/analytics"

        def wait_for_timeout(self, ms):
            pass

    snaps, judged = iter(range(1, 10)), []
    monkeypatch.setattr(back, "locate", lambda page, arg, wait: Target(0 if arg == "absent" else 1))
    monkeypatch.setattr(back, "snap", lambda page: {"n": next(snaps)})
    monkeypatch.setattr(back, "judge", lambda was, now, **k: judged.append(was["n"]) or [])
    flow = {"steps": [("mark", "p"), ("tap?", "absent"), ("tap", "row"), ("same", "p")]}
    assert back.run_flow(Page(), flow) == []
    assert judged == [2]  # the mark was taken again at the real tap, not left at the first snap


def test_backnot_passes_on_blank_or_a_screen_not_matching():
    from screens import APP_SCREEN, SUMMARY_OR_LOG
    assert back.judge_not("about:blank", APP_SCREEN) == []
    assert back.judge_not("http://127.0.0.1:8071/auth", APP_SCREEN) == []
    assert back.judge_not("http://127.0.0.1:8071/", SUMMARY_OR_LOG) == []
    assert back.judge_not("http://127.0.0.1:8071/analytics", SUMMARY_OR_LOG) == []


def test_backnot_fails_on_a_matching_screen():
    from screens import APP_SCREEN, SUMMARY_OR_LOG
    assert back.judge_not("http://h:1/", APP_SCREEN) == ["landed on / (matches ^/(?!auth|invite/))"]
    assert back.judge_not("http://h:1/friends?x=1", APP_SCREEN)
    assert back.judge_not("http://h:1/workouts/12/summary", SUMMARY_OR_LOG)
    assert back.judge_not("http://h:1/log/abc", SUMMARY_OR_LOG)


def test_at_checks_the_current_path():
    assert back.judge_at("http://h:1/auth", "^/auth") == []
    assert back.judge_at("http://h:1/", "^/auth") == ["at /, expected a path matching ^/auth"]


def test_backnot_is_a_check_and_takes_one_regex():
    back.check_flow({"name": "x", "steps": [("goto", "/"), ("backnot", "^/")]})
    for bad in ([("backnot",)], [("backnot", "^/", "m")], [("at", "^/")]):
        try:
            back.check_flow({"name": "x", "steps": bad})
        except ValueError:
            continue
        raise AssertionError(bad)


def _flows(state):
    return next(s["back"] for s in SCREENS if s["name"] == state)


def test_redirect_flows_and_logger_scroll_are_covered():
    logout = next(f for f in _flows("Home") if "log out" in f["name"])
    assert ("backnot", __import__("screens").APP_SCREEN) in logout["steps"]
    assert any(st[0] == "backnot" for st in _flows("Workout summary")[0]["steps"])
    steps = _flows("Logger - exercise screen")[0]["steps"]
    i = steps.index(("mark", "workout"))
    assert steps[i - 1][0] == "scroll"
