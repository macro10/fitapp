"""Jump check (jump.py): late data must not move what the user already sees."""
import json
import pathlib
import sys
import urllib.parse

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import jump  # noqa: E402

API = "/api/goal/"


def item(id=1, name="Chest day", top=300, seen=True):
    return {"id": id, "name": name, "top": top, "seen": seen}


# --- the judging ---

def moves(before, after):
    return list(jump.moved(before, after).values())


def test_what_was_visible_and_moved_more_than_4_px_is_a_jump():
    assert moves([item(top=300)], [item(top=304)]) == []
    assert moves([item(top=300)], [item(top=305)]) == [("Chest day", 5)]
    assert moves([item(top=300)], [item(top=290)]) == [("Chest day", -10)]


def test_content_nobody_saw_or_that_left_the_page_is_no_jump():
    assert moves([item(top=900, seen=False)], [item(top=990)]) == []
    assert moves([item()], []) == []
    assert moves([], [item()]) == []


def test_content_pushed_out_of_view_is_a_jump():
    assert moves([item(top=700)], [item(top=950, seen=False)]) == [("Chest day", 250)]


def test_a_loading_line_is_a_placeholder_like_a_skeleton():
    for name in ("Loading…", "Loading workout...", "loading exercises…"):
        assert moves([item(name=name, top=300)], [item(name=name, top=356)]) == []
    for name in ("Loading", "Loading dock carry", "Not loading…"):
        assert moves([item(name=name, top=300)], [item(name=name, top=356)]) == [(name, 56)]


def test_an_element_built_again_with_the_same_text_is_the_same_content():
    assert moves([item(1, "Recent", 300)], [item(9, "Recent", 340)]) == [("Recent", 40)]
    twice = [item(8, "Recent", 340), item(9, "Recent", 400)]
    assert moves([item(1, "Recent", 300)], twice) == []  # which one it was is unknown


def test_a_problem_names_the_first_element_the_distance_and_the_answer():
    assert jump.problems_of(API, []) == []
    got, = jump.problems_of(API, [("Row 1", 60), ("Row 2", 61)])
    assert got == {"answer": API, "px": 60, "names": ["Row 1", "Row 2"],
                   "text": f'"Row 1" moved down 60 px when {API} answered (+1 more)'}
    assert jump.problems_of(API, [("Row 1", -12)])[0]["text"] == f'"Row 1" moved up 12 px when {API} answered'


def test_elements_that_move_differently_after_one_answer_are_separate_problems():
    got = jump.problems_of(API, [("Title", -40), ("Row 1", 300), ("Row 2", 300), ("Foot", 90)])
    assert [(p["names"], p["px"]) for p in got] == [(["Row 1", "Row 2"], 300), (["Foot"], 90), (["Title"], -40)]


KNOWN = {("Home", API, "Row 1"): (60, "rows under the goal card")}


def judge(*jumps, answer=API, name="Home", known=KNOWN, unjudged=()):
    return jump.verdict(name, jump.problems_of(answer, list(jumps)), known, unjudged)


def test_a_state_like_another_page_shares_its_expected_jumps_and_no_more():
    known = {("Progress", API, "Row 1"): (60, "rows under the goal card")}

    def like(*jumps, page="Progress"):
        return jump.verdict("Progress - areas", jump.problems_of(API, list(jumps)), known, like=page)[0]
    assert like(("Row 1", 60)) == "expected-fail"
    assert like() == "pass"  # gone: reported by Progress only
    assert like(("Row 9", 60)) == like(("Row 1", 71)) == like(("Row 1", 60), page=None) == "fail"


def test_an_expected_failure_is_the_same_element_direction_request_and_rough_distance():
    assert judge(known={}) == ("pass", "pass")
    assert judge(("Row 1", 60), known={})[0] == "fail"
    status, text = judge(("Row 1", 60))
    assert status == "expected-fail" and text.startswith("expected-fail (rows under the goal card): \"Row 1\" moved down 60")
    assert judge(("Row 0", 60), ("Row 1", 60))[0] == "expected-fail"  # pushed along by the same block
    assert judge(("Row 1", 70))[0] == judge(("Row 1", 50))[0] == "expected-fail"
    assert judge(("Row 1", 71))[0] == judge(("Row 1", 49))[0] == "fail"
    assert judge(("Row 1", -60))[0] == "fail"
    assert judge(("Row 9", 60))[0] == "fail"
    assert judge(("Row 1", 60), answer="/api/other/")[0] == "fail"
    assert judge(("Row 1", 60), name="Feed")[0] == "fail"


def test_a_large_expected_distance_has_no_more_room_than_a_small_one():
    known = {("Home", API, "Row 1"): (326, "a section appears")}
    assert judge(("Row 1", 336), known=known)[0] == "expected-fail"
    assert judge(("Row 1", 337), known=known)[0] == "fail"


def test_a_small_expected_distance_keeps_its_direction():
    assert judge(("Row 1", -5), known={("Home", API, "Row 1"): (5, "row grows")})[0] == "fail"


def test_an_entry_whose_distance_depends_on_data_has_its_own_room():
    known = {("Home", API, "Row 1"): (127, "comments", 40)}
    assert judge(("Row 1", 167), known=known)[0] == judge(("Row 1", 87), known=known)[0] == "expected-fail"
    assert judge(("Row 1", 168), known=known)[0] == judge(("Row 1", 86), known=known)[0] == "fail"


def test_a_new_jump_next_to_an_expected_one_fails():
    status, text = judge(("Row 1", 60), ("Title", -40))
    assert status == "fail" and '"Title" moved up 40' in text and '"Row 1"' not in text


def test_an_expected_jump_that_is_gone_is_reported_also_next_to_a_new_one():
    status, text = judge()
    assert status == "xpass" and text.startswith("FAIL: ") and "\"Row 1\" after " + API in text and "EXPECTED" in text
    status, text = judge(("Title", -40))
    assert status == "fail" and '"Title" moved up 40' in text and "\"Row 1\" after " + API in text


def test_what_was_not_judged_is_named_and_fails():
    status, text = judge(known={}, unjudged=["/api/x/", "/api/y/"])
    assert status == "fail" and "not judged" in text and "/api/x/, /api/y/" in text
    status, text = judge(unjudged=[API])
    assert status == "fail" and "EXPECTED" not in text  # nobody knows whether that jump is gone


def test_answers_come_in_a_fixed_order_with_the_app_shell_first():
    paths = ["/api/workouts/12/", "/api/feed/", "/api/profile/", "/api/workouts/7/"]
    assert jump.next_answer(paths) == jump.next_answer(paths[::-1]) == "/api/profile/"
    assert jump.next_answer(["/api/workouts/12/", "/api/feed/"]) == "/api/feed/"
    assert jump.endpoint("/api/workouts/12/glance/") == "/api/workouts/:id/glance/"
    assert jump.endpoint("/api/recaps/2026-12-21/") == "/api/recaps/:id/"


def test_states_that_open_the_same_page_share_one_check():
    home = {"name": "Home", "path": "/", "steps": []}
    menu = {"name": "Home - menu", "path": "/", "steps": [("click", "menu")]}
    error = {"name": "Home - error", "path": "/", "steps": [], "mock": [("**/api/**", 500)]}
    states = [home, menu, error]
    assert [jump.page_name(s, states) for s in states] == ["Home", "Home", "Home - error"]


def test_no_expected_failure_is_dead():
    from screens import SCREENS
    pages = {jump.page_name(s, SCREENS) for s in SCREENS}
    assert {name for name, *_ in jump.EXPECTED} <= pages


# --- static pages with late answers ---

BASE = "http://jump.test"
PAGE = """<!doctype html><style>body, h1, p, ul { margin: 0; font: 16px/24px sans-serif } .card { box-sizing: border-box }
.animate-pulse { background: #eee }</style><main><h1>Home</h1>%s<ul><li>Bench Press</li><li>Squat</li></ul></main>
<script>const late = (url, fn) => fetch(url).then((r) => r.json()).then(fn);
const el = (id) => document.getElementById(id);%s</script>"""


@pytest.fixture(scope="module")
def browser():
    sync_api = pytest.importorskip("playwright.sync_api")
    with sync_api.sync_playwright() as p:
        browser = p.chromium.launch()
        yield browser
        browser.close()


def checked(browser, blocks, script, judged=()):
    page = browser.new_page(viewport={"width": 390, "height": 800})

    def serve(route):
        path = urllib.parse.urlsplit(route.request.url).path
        if path.startswith("/api/"):
            route.fulfill(json={"path": path})
        else:
            route.fulfill(content_type="text/html", body=PAGE % (blocks, script))
    page.route(BASE + "/**", serve)
    try:
        return jump.check(page, BASE + "/", judged)
    finally:
        page.close()


def test_a_late_block_that_pushes_content_down_fails(browser):
    got = checked(browser, '<div id="goal"></div>',
                  "late('/api/goal/', () => { el('goal').innerHTML = '<div style=\"height: 90px\">3 of 4 days</div>' })")
    assert [(p["answer"], p["px"]) for p in got["problems"]] == [("/api/goal/", 90)]
    assert '"Bench Press" moved down 90 px when /api/goal/ answered' in got["problems"][0]["text"]


def test_a_skeleton_replaced_in_place_passes(browser):
    got = checked(browser, '<div id="goal"><div class="animate-pulse" style="height: 90px"></div></div>',
                  "late('/api/goal/', () => { el('goal').innerHTML = '<div style=\"height: 90px\">3 of 4 days</div>' })")
    assert got == {"answers": 1, "problems": [], "unjudged": [], "redirect": None}


def test_the_real_case_a_skeleton_9_px_shorter_than_its_card(browser):
    got = checked(browser, '<div id="goal"><div class="animate-pulse" style="height: 227px"></div></div>',
                  "late('/api/goal/', () => { el('goal').innerHTML = '<div class=card style=\"height: 236px\">Goal</div>' })")
    assert [p["px"] for p in got["problems"]] == [9]


def test_a_late_block_below_the_visible_content_or_below_the_fold_passes(browser):
    got = checked(browser, "", "late('/api/a/', () => document.querySelector('main').insertAdjacentHTML('beforeend', '<p>More</p>'))")
    assert got["problems"] == []
    got = checked(browser, "", "document.querySelector('main').insertAdjacentHTML('beforeend', "
                               "'<div style=\"height: 900px\"></div><div id=low></div><p>Far down</p>');"
                               "late('/api/a/', () => { el('low').style.height = '80px' })")
    assert got["problems"] == []


def test_the_answer_that_moved_the_content_is_named(browser):
    script = """late('/api/profile/', () => {}); late('/api/b/', () => { el('goal').style.height = '40px' });
late('/api/a/', () => {}); late('/api/workouts/1/', () => {}); late('/api/workouts/2/', () => {});"""
    got = checked(browser, '<div id="goal"></div>', script)
    assert [(p["answer"], p["px"]) for p in got["problems"]] == [("/api/b/", 40)]
    assert got["answers"] == 4  # the two workouts answer together


def test_a_request_made_after_an_answer_is_held_too(browser):
    got = checked(browser, '<div id="goal"></div>',
                  "late('/api/a/', () => late('/api/then/', () => { el('goal').style.height = '40px' }))")
    assert [p["answer"] for p in got["problems"]] == ["/api/then/"]


def test_content_that_waits_at_most_a_moment_for_the_answers_is_seen_when_they_are_later(browser):
    """Progress shows its lower cards after 800 ms even when the top card has no answer yet."""
    got = checked(browser, '<div id="goal"></div><p id="rest" style="visibility: hidden">Consistency</p>',
                  "setTimeout(() => { el('rest').style.visibility = 'visible' }, 800);"
                  "late('/api/goal/', () => { el('goal').style.height = '40px' })")
    assert "Consistency" in got["problems"][0]["text"] and got["problems"][0]["px"] == 40


def test_a_slide_in_is_no_jump(browser):
    got = checked(browser, "", "document.head.insertAdjacentHTML('beforeend', '<style>@keyframes in { from "
                               "{ transform: translateY(60px) } } main { animation: in 300ms }</style>'); late('/api/a/', () => {})")
    assert got["problems"] == []


def test_a_redirect_to_a_page_that_is_judged_itself_is_not_judged_twice(browser):
    script = "history.replaceState(null, '', '/goals'); fetch('/api/goal/')"
    assert checked(browser, "", script, {"/goals"}) == {"answers": 0, "problems": [], "unjudged": [], "redirect": "/goals"}
    assert checked(browser, "", script)["answers"] == 1


GROW = "el('goal').style.height = '90px'"


@pytest.mark.parametrize("script", [
    "late('/api/a/', () => setTimeout(() => { %s }, 200))",
    "late('/api/a/', () => setTimeout(() => { %s }, 900))",
    "late('/api/a/', () => setTimeout(() => { el('goal').style.height = '10px'; setTimeout(() => { %s }, 900) }, 900))",
    "setTimeout(() => late('/api/a/', () => { %s }), 200)",
    "late('/api/a/', () => setTimeout(() => late('/api/b/', () => { %s }), 500))",
    "late('/api/a/', () => { history.replaceState(null, '', '/?tab=1'); %s })",
], ids=["timer", "slow timer", "timer after timer", "first fetch late", "later fetch", "query changes"])
def test_a_push_that_comes_later_is_a_jump(browser, script):
    got = checked(browser, '<div id="goal"></div>', script % GROW)
    assert [p["px"] for p in got["problems"]] == [90]


def test_a_push_that_is_undone_a_moment_later_is_a_jump(browser):
    got = checked(browser, '<div id="goal"></div>',
                  "late('/api/a/', () => { %s; setTimeout(() => { el('goal').style.height = '0' }, 300) })" % GROW)
    assert [p["px"] for p in got["problems"]] == [90]


SAME_TEXT = """document.querySelector('main').insertAdjacentHTML('beforeend',
  '<p id=other style="position: absolute; top: 500px">Bench Press</p>');
late('/api/a/', () => { %s; el('other').style.top = '%dpx'; %s })"""


@pytest.mark.parametrize("px", [-60, -300, 260])
def test_another_element_with_the_text_of_a_known_jump_is_judged_too(browser, px):
    got = checked(browser, '<div id="goal"></div>', SAME_TEXT % (GROW, 500 + px, ""))
    assert {p["px"] for p in got["problems"]} == {90, px}
    known = {("Home", "/api/a/", "Bench Press"): (90, "known")}
    status, text = jump.verdict("Home", got["problems"], known)
    assert status == "fail" and f"{abs(px)} px" in text and "90 px" not in text


def test_another_element_with_the_same_text_is_judged_also_when_it_moves_back(browser):
    back = "setTimeout(() => { el('other').style.top = '500px' }, 300)"
    got = checked(browser, '<div id="goal"></div>', SAME_TEXT % (GROW, 440, back))
    assert {p["px"] for p in got["problems"]} == {90, -60}


def test_a_push_that_starts_slowly_is_measured_at_its_end(browser):
    got = checked(browser, '<div id="goal" style="height: 0; transition: height 1500ms cubic-bezier(.9, 0, 1, 1)"></div>',
                  "late('/api/a/', () => { %s })" % GROW)
    assert [p["px"] for p in got["problems"]] == [90]


def test_an_answer_that_opens_another_screen_is_not_compared(browser):
    got = checked(browser, '<div id="goal"></div>', "late('/api/a/', () => { history.replaceState(null, '', '/x'); %s })" % GROW)
    assert got["problems"] == []


def test_a_page_that_never_stops_changing_ends(browser):
    got = checked(browser, '<div id="goal"></div>',
                  "late('/api/a/', () => {}); let h = 0; setInterval(() => { el('goal').style.height = `${h += 10}px` }, 700)")
    assert got["answers"] == 1


def test_many_endpoints_are_all_judged_and_a_page_that_keeps_asking_says_what_was_not(browser, monkeypatch):
    many = "for (let i = 10; i < 27; i++) late(`/api/x${i}/`, () => { if (i === 26) %s })" % GROW
    got = checked(browser, '<div id="goal"></div>', many)
    assert got["answers"] == 17 and [p["answer"] for p in got["problems"]] == ["/api/x26/"] and got["unjudged"] == []
    monkeypatch.setattr(jump, "MAX_ANSWERS", 15)
    got = checked(browser, '<div id="goal"></div>', many)
    assert got["answers"] == 15 and got["unjudged"] == ["/api/x25/", "/api/x26/"]


# --- the wiring in atlas.py ---

def run(monkeypatch, state, states, screens, got, seen=None):
    """(run_jump's result, the paths it let the check skip)."""
    pytest.importorskip("playwright.sync_api")
    from unittest.mock import MagicMock

    import atlas
    skippable = []
    monkeypatch.setattr(atlas, "SCREENS", screens)
    monkeypatch.setattr(atlas, "new_context", MagicMock())
    monkeypatch.setattr(jump, "check", lambda page, path, judged: skippable.extend(judged) or
                        {"answers": 1, "problems": [], "unjudged": [], "redirect": None, **got})
    return atlas.run_jump(None, "", state, 390, {}, {}, {} if seen is None else seen, states), skippable


HOME = {"name": "Home", "path": "/", "steps": []}
OLD = {"name": "Old home", "path": "/old", "steps": []}


def test_a_redirect_is_skipped_only_for_a_page_of_this_run_in_the_same_setting(monkeypatch):
    other = {**HOME, "name": "Home - no data", "user": "empty"}
    (line, failed), paths = run(monkeypatch, OLD, [HOME, OLD], [HOME, OLD], {"answers": 0, "redirect": "/"})
    assert "/" in paths and "judged there" in line and not failed
    for states in ([OLD], [OLD, other]):
        (line, _), paths = run(monkeypatch, OLD, states, [HOME, OLD, other], {"redirect": "/"})
        assert "/" not in paths and line == "jump: pass"


def test_a_redirect_judged_here_uses_the_known_jumps_of_the_page_it_lands_on(monkeypatch):
    monkeypatch.setattr(jump, "EXPECTED", KNOWN)
    got = {"redirect": "/", "problems": jump.problems_of(API, [("Row 1", 60)])}
    (line, failed), _ = run(monkeypatch, OLD, [OLD], [HOME, OLD], got)
    assert line.startswith("jump: expected-fail") and not failed


def test_a_page_with_answers_that_were_not_judged_fails(monkeypatch):
    (line, failed), _ = run(monkeypatch, HOME, [HOME], [HOME], {"unjudged": ["/api/x/"]})
    assert failed and "not judged" in line and "/api/x/" in line


def test_the_same_page_is_judged_once_and_names_the_state_of_this_run(monkeypatch):
    menu, sheet = {**HOME, "name": "Home - menu"}, {**HOME, "name": "Home - sheet"}
    screens, seen = [HOME, menu, sheet], {}
    (line, _), _ = run(monkeypatch, menu, [menu, sheet], screens, {}, seen)
    assert line == "jump: pass"
    (line, _), _ = run(monkeypatch, sheet, [menu, sheet], screens, {}, seen)
    assert "same page as 'Home - menu'" in line


def test_a_page_without_data_has_nothing_to_judge(browser):
    assert checked(browser, "", "") == {"answers": 0, "problems": [], "unjudged": [], "redirect": None}


def test_a_change_of_the_check_runs_every_state():
    import affected
    assert affected.classify("tools/ui_atlas/jump.py") == affected.ALL
