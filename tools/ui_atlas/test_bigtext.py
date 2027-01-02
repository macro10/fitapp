"""Big text check (bigtext.py): at 320 px with 200% text everything stays readable."""
import datetime as dt
import json
import pathlib
import re
import sys
from unittest import mock

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import atlas  # noqa: E402
import bigtext  # noqa: E402
from screens import SCREENS, check_like  # noqa: E402

# Some names of the app's exercise list, which a run reads from the app (atlas.lift_names).
LIFTS = ["Dumbbell Flyes", "Incline Dumbbell Flyes", "Dumbbell Shoulder Press", "Barbell Squat", "Barbell Squat To A Bench", "Deadlift",
         "Barbell Bench Press - Medium Grip", "Dips - Chest Version", "Landmine Press", "Bent Over Barbell Row", "Wide-Grip Lat Pulldown",
         "Calf Raise (Seated)"]


@pytest.fixture(autouse=True)
def lifts(monkeypatch):
    monkeypatch.setattr(bigtext, "NAMES", dict(bigtext.NAMES))
    bigtext.use_lifts(LIFTS)


# --- the judging ---


def text(words="Chest day", lines=((32, 100, 172, 136),), **kw):
    return {"kind": "text", "id": kw.pop("id", 1), "text": words, "lines": [list(b) for b in lines], "broken": [], "cuts": [],
            "badge": False, "control": False, "room": 256, "layer": 0, "within": [], "frames": [], **kw}


def kinds(*items, sideways=0):
    got = {"items": list(items), "sideways": sideways, "wide": "Chart", "content": 256}
    return [(p["kind"], p["name"]) for p in bigtext.problems_of(got)]


def side(to, ellipsis=False):
    return {"axis": "x", "from": 0, "to": to, "ellipsis": ellipsis}


def test_a_text_that_sticks_out_of_its_box_is_cut():
    assert kinds(text(cuts=[side(171)])) == []
    assert kinds(text(cuts=[side(150)])) == [("cut", "Chest day")]
    assert kinds(text(cuts=[{"axis": "y", "from": 0, "to": 133, "ellipsis": False}])) == []  # only the room under the letters
    assert kinds(text(cuts=[{"axis": "y", "from": 0, "to": 120, "ellipsis": False}])) == [("cut", "Chest day")]


def test_an_ellipsis_may_cut_only_a_text_that_can_be_read_elsewhere_and_still_says_something():
    long = "Barbell Bench Press"
    half = [side(120, ellipsis=True)]
    assert kinds(text(long, cuts=half)) == [("cut", long)]
    assert kinds(text(long, cuts=half, control=True)) == []
    assert kinds(text(long, cuts=half), text(long, [(32, 300, 172, 336)], id=2)) == []
    assert kinds(text(long, cuts=[side(50, ellipsis=True)], control=True)) == [("cut", long)]  # two letters left
    assert kinds(text("Chest sets usual 4", cuts=half, control=True)) == [("cut", "Chest sets usual 4")]  # the number is lost


def test_a_broken_word_fails_unless_it_is_wider_than_the_content():
    def word(width):
        return text(broken=[{"word": "Chest", "lines": 2, "width": width}])
    assert kinds(word(256)) == [("broken", "Chest day")]
    assert kinds(word(257)) == []


def test_a_wrapped_text_in_a_column_of_less_than_6_characters_is_narrow():
    two = [(0, 0, 90, 36), (0, 48, 90, 84)]  # 20 px a character
    assert kinds(text(lines=two, room=119)) == [("narrow", "Chest day")]
    assert kinds(text(lines=two, room=121)) == []
    assert kinds(text(room=60)) == []  # on one line


def test_texts_on_top_of_each_other_overlap_but_not_those_under_a_bar():
    over = text("Done", [(100, 110, 200, 146)], id=2)
    assert kinds(text(), over) == [("overlap", "Chest day")]
    assert kinds(text(), {**over, "layer": 7}) == []
    assert kinds(text(), text("Done", [(100, 132, 200, 168)], id=2)) == []  # the boxes meet, the letters do not


def elements(*items):
    got = {"items": list(items), "sideways": 0, "wide": "", "content": 256}
    return [p["element"] for p in bigtext.problems_of(got)]


def test_an_overlap_is_named_after_both_whichever_is_higher():
    def pair(top, words="Friends"):
        return elements(text("Progress"), text(words, [(100, top, 200, top + 36)], id=2))
    assert pair(99.5) == pair(100) == pair(100.5) == ["Friends / Progress"]
    assert pair(110, "Delete account") == ["Delete account / Progress"]  # a new partner is a new problem
    assert pair(110, "3 sets") == pair(90, "1 set") == ["# set / Progress"]


@pytest.mark.parametrize("kind, name", [("icon", "an icon"), ("control", "Save")])
def test_an_overlap_with_an_icon_or_a_control_names_it(kind, name):
    other = {"kind": kind, "id": 5, "name": name, "box": [100, 90, 150, 140], "layer": 0, "within": [], "frames": []}
    assert elements(text(), other) == elements(other, text()) == [" / ".join(sorted(["Chest day", name]))]


def test_a_text_on_a_control_overlaps_unless_it_is_the_controls_own():
    button = {"kind": "control", "id": 5, "name": "Save", "box": [100, 90, 200, 140], "layer": 0, "within": [], "frames": []}
    assert kinds(text(), button) == [("overlap", "Chest day")]
    assert kinds(text(within=[5]), button) == []


def test_one_px_of_sideways_scroll_is_rounding():
    assert kinds(text(), sideways=1) == []
    assert kinds(text(), sideways=2) == [("sideways", "Chart")]


def test_developer_pages_are_not_judged():
    state = next(s for s in SCREENS if s["name"].startswith("Dev - "))
    assert atlas.run_bigtext(None, "", state, {}, {}, {}, SCREENS, None) == ("bigtext: n/a (developer page)", False)


def test_every_element_is_judged_also_with_the_same_text():
    assert kinds(text(cuts=[side(100)]), text(id=2, lines=[(32, 300, 172, 336)], cuts=[side(100)])) == [("cut", "Chest day")] * 2


# --- the known list ---

@pytest.fixture
def known(monkeypatch, tmp_path):
    """Makes a bigtext.Known over a file with two pages."""
    path = tmp_path / "known.json"
    path.write_text(json.dumps({"Home": [{"kind": "cut", "element": "#", "count": 2}],
                                "Feed": [{"kind": "broken", "element": "Bench Press", "count": 1}]}))
    monkeypatch.setattr(bigtext, "KNOWN_FILE", path)
    return bigtext.Known


def problems(*found):
    return [{"kind": k, "element": bigtext.element_of(n), "changes": bigtext.changes(n), "text": f"{k} {n}"} for k, n in found]


TWO_DATES = [("cut", "Mon, Dec 1"), ("cut", "Thursday, January 12")]


def test_changed_dates_and_numbers_are_still_the_same_element():
    assert {bigtext.element_of(t) for t in ("Mon, Dec 1", "Thursday, January 12", "Sat, May 30")} == {"#"}
    assert bigtext.element_of("1,234.5 lb in 12:30") == bigtext.element_of("80 lb in 9:05") == "# lb in #"
    assert bigtext.element_of("Monster Decline Press") == "Monster Decline Press"
    ends = [bigtext.element_of(f"{n} sets of the longest exercise name of them all") for n in (9, 100)]
    assert ends[0] == ends[1]  # shortened after, not before


@pytest.mark.parametrize("texts", [
    ("Good morning, atlas", "Good afternoon, atlas", "Good evening, atlas"),
    ("Today", "Yesterday", "Wednesday", "Nov 28", "Nov 28, 2025"),
    ("now", "23m", "1h 05m", "3d", "2w"),
    ("5 minutes ago", "an hour ago", "1 day ago", "3 weeks ago"),
    ("This week", "Last week", "Week of Nov 24", "Week of Dec 29, 2025"),
    ("Dec 22 – 28", "Dec 29 – Jan 4", "Dec 29, 2025 – Jan 4, 2026"),
    ("This week · 1 workout", "Week of Nov 24 · 3 workouts"),
    ("August", "May 2026"),
    ("Last month", "This week", "Next year"),
    ("1 rep", "5 reps"), ("1 set", "12 sets"), ("1 day", "3 days"), ("1 exercise", "4 exercises"), ("1 PR", "2 PRs"),
    ("1 workout", "9 workouts"), ("1 lift up", "3 lifts up"), ("1 comment", "2 comments"), ("1 more draft", "2 more drafts"),
    ("1 more friend request", "2 more friend requests"), ("3 exercises · 1 set", "1 exercise · 9 sets"), ("workout", "workouts"),
], ids=lambda texts: texts[0])
def test_a_text_that_changes_with_the_time_stays_the_same_element(texts):
    assert len({bigtext.element_of(t) for t in texts}) == 1


def test_words_that_only_look_like_a_time_are_kept():
    for t in ("Good form", "Weekly goal", "Know your best", "Monday-free Marching"[13:], "Maya", "Bench sets", "# setsuna"):
        assert bigtext.element_of(t) == t


def test_an_update_also_records_what_only_other_days_show(tmp_path, monkeypatch):
    monkeypatch.setattr(bigtext, "KNOWN_FILE", tmp_path / "known.json")
    today, monday = problems(("cut", "Chest")), problems(("cut", "Chest"), ("narrow", "Your week"))
    update = bigtext.Known(update=True)
    update.verdict("Home", today, [monday, today])
    assert update.fixed == []
    update.save()
    for day in (today, monday):
        known = bigtext.Known()
        assert not known.verdict("Home", day)[1]
        assert known.fixed == []  # not gone, only not today
    assert bigtext.Known().verdict("Home", monday + problems(("narrow", "Your week")) * 3)[1]
    gone = bigtext.Known()
    gone.verdict("Home", [])
    assert len(gone.fixed) == 1 and "Chest" in gone.fixed[0]


def test_the_other_days_are_a_monday_morning_and_a_sunday_evening():
    now = dt.datetime(2026, 12, 27, 14, 0, tzinfo=bigtext.ZONE)
    days = [now + dt.timedelta(milliseconds=ms) for ms in bigtext.other_days(now)]
    assert [d.strftime("%a %d %H") for d in days] == ["Mon 28 08", "Sun 03 20"]


def test_known_problems_do_not_fail_but_are_no_pass(known):
    assert known().verdict("Home", problems(*TWO_DATES)) == ("known 2", False)
    assert known().verdict("Profile", []) == ("pass", False)


@pytest.mark.parametrize("new", [("broken", "Mon, Dec 1"), ("cut", "Chest")])
def test_another_kind_or_another_element_fails(known, new):
    assert known().verdict("Home", problems(*TWO_DATES, new)) == (f"FAIL: {new[0]} {new[1]}", True)


@pytest.mark.parametrize("recorded, passes, fails", [(1, 3, 4), (2, 4, 5), (3, 6, 7), (8, 16, 17)])
def test_a_known_problem_fails_only_when_there_are_far_more_of_it(known, recorded, passes, fails):
    def verdict(count):
        k = known()
        k.pages = {"Home": [{"kind": "cut", "element": "#", "count": recorded}]}
        return k.verdict("Home", problems(TWO_DATES[0]) * count)
    assert verdict(passes) == (f"known {passes}", False)  # more than twice as many, and 3 more
    assert verdict(fails) == ("FAIL: " + "; ".join(["cut Mon, Dec 1"] * (fails - recorded)), True)


def feed_verdict(known, now, element, recorded=1):
    k = known()
    k.pages = {"Feed": [{"kind": now[0]["kind"], "element": element, "count": recorded}]}
    return k.verdict("Feed", now)


def test_one_more_of_a_text_that_never_changes_is_a_new_problem(known):
    maya = problems(("cut", "Maya"))
    assert feed_verdict(known, maya, "Maya") == ("known 1", False)
    assert feed_verdict(known, maya * 2, "Maya") == ("FAIL: cut Maya", True)
    assert feed_verdict(known, maya * 4, "Maya", recorded=3) == ("FAIL: cut Maya", True)


@pytest.mark.parametrize("words", ["Mon, Dec 1", "3d", "80 lb", "Good morning, atlas", "workouts",
                                   "Barbell Bench Press with a medium grip and 3 sets"])  # the number is not in the shortened name
def test_a_text_that_changes_with_the_day_may_occur_more_often(known, words):
    now, element = problems(("cut", words)), bigtext.element_of(words)
    assert feed_verdict(known, now * 3, element) == ("known 3", False)
    assert feed_verdict(known, now * 4, element)[1]


@pytest.mark.parametrize("words, other, loose", [
    ("Maya", "Noah", False), ("Maya", "2d", True), ("3 sets", "Noah", True)])
def test_an_overlap_is_counted_strictly_when_neither_text_changes(known, words, other, loose):
    items = [text(words), text(other, [(100, 110, 200, 146)], id=2)]
    now = bigtext.problems_of({"items": items, "sideways": 0, "wide": "", "content": 256})
    assert feed_verdict(known, now * 2, now[0]["element"])[1] is not loose


@pytest.mark.parametrize("name, whole, loose", [
    ("Save", "Save", False), ("an icon", None, False),
    ("Chest, Shoulders and Arms Workout with No", "Chest, Shoulders and Arms Workout with Noah, Dec 3", True)])
def test_an_overlap_with_a_control_looks_at_its_whole_name(known, name, whole, loose):
    other = {"kind": "control" if whole else "icon", "id": 5, "name": name, "box": [100, 90, 150, 140], "layer": 0, "within": [],
             "frames": [], **({"whole": whole} if whole else {})}
    now = bigtext.problems_of({"items": [text("Maya"), other], "sideways": 0, "wide": "", "content": 256})
    assert feed_verdict(known, now * 2, now[0]["element"])[1] is not loose


@pytest.mark.parametrize("texts, element", [
    (("Bent Over Barbell Row: 185 lb, heaviest yet", "Landmine Press: 105 lb, heaviest yet"), "{lift}: # lb, heaviest yet"),
    (("Barbell Bench Press - Medium Grip, Landmine Press", "Barbell Squat, Wide-Grip Lat Pulldown"), "{lift}, {lift}"),
    (("More actions for Back and Shoulders Workout", "More actions for Legs Workout"), "More actions for {workout}")],
    ids=["record", "template", "workout"])
def test_a_seeded_name_inside_a_text_does_not_matter(texts, element):
    assert {bigtext.element_of(t) for t in texts} == {element}


@pytest.mark.parametrize("words", [
    "Landmine Press", "Back Workout",  # nothing but the name: lists show many, each is its own problem
    "Decline Dumbbell Flyes", "Dumbbell Flyes - With Bands", "Chest, Arms and Back Workout",  # another name around it
    "Cable Crossover: heaviest yet", "More actions for Untitled Workout"])  # not a name of the app or the seed
def test_other_names_are_kept(words):
    assert bigtext.element_of(words) == words[:40]


@pytest.mark.parametrize("name", LIFTS)
def test_every_lift_of_the_app_is_found_whole(name):
    assert bigtext.element_of(f"{name}: 105 lb, heaviest yet") == "{lift}: # lb, heaviest yet"
    assert bigtext.element_of(name) == name


def test_a_name_that_is_cut_short_is_not_taken_for_the_lift():
    assert bigtext.element_of("Barbell Bench Press - Medi: 105 lb") == "Barbell Bench Press - Medi: # lb"
    assert bigtext.element_of("Landmine Pre…, heaviest yet") == "Landmine Pre…, heaviest yet"


def test_nothing_is_judged_without_the_names_of_the_app(monkeypatch):
    monkeypatch.setattr(bigtext, "NAMES", {})
    with pytest.raises(RuntimeError, match="use_lifts"):
        bigtext.element_of("Barbell Squat: 105 lb")
    with pytest.raises(ValueError):
        bigtext.use_lifts([])


def answer(status=200, body=None):
    r = atlas.requests.Response()
    r.status_code, r._content = status, json.dumps(body).encode()
    return r


def test_the_lift_names_are_those_the_app_returns(monkeypatch):
    get = mock.Mock(return_value=answer(body=[{"id": 1, "name": "Deadlift"}, {"id": 2, "name": "Barbell Squat"}]))
    monkeypatch.setattr(atlas.requests, "get", get)
    assert atlas.lift_names("http://atlas.test", {"access": "abc"}) == ["Deadlift", "Barbell Squat"]
    assert get.call_args[0] == ("http://atlas.test/api/exercises/",) and get.call_args[1]["headers"] == {"Authorization": "Bearer abc"}


@pytest.mark.parametrize("got", [answer(500, []), answer(body=[]), answer(body={"detail": "no"}), answer(body=[{"id": 1}]),
                                 atlas.requests.ConnectionError("refused")], ids=["500", "empty", "no list", "no name", "no app"])
def test_a_run_stops_when_the_app_gives_no_lift_names(monkeypatch, got):
    monkeypatch.setattr(atlas.requests, "get", mock.Mock(side_effect=[got]))
    with pytest.raises(SystemExit, match="exercise names"):
        atlas.lift_names("http://atlas.test", {"access": "abc"})


ROW, PRESS = "Bent Over Barbell Row: 185 lb, heaviest yet", "Landmine Press: 105 lb, heaviest yet"


def test_a_known_problem_with_another_lift_is_known_and_everything_else_fails(known):
    def verdict(*found):
        k = known()
        k.pages = {"Home": [{"kind": "narrow", "element": bigtext.element_of(ROW), "count": 1}]}
        return k.verdict("Home", problems(*found))[1]
    row, press = ("narrow", ROW), ("narrow", PRESS)
    assert not verdict(row) and not verdict(press)
    assert verdict(row, press) and verdict(press, press)  # a higher count, strictly: two lifts now share an entry
    assert verdict(("cut", PRESS))  # another kind
    assert verdict(press, ("narrow", "Your week"))  # another element
    assert verdict(("narrow", "Landmine Press: 105 lb, lightest yet"))  # new words
    assert verdict(("narrow", "Landmine Press"))


def test_an_overlap_with_a_control_masks_a_name_that_its_shortened_name_cuts():
    whole = "More actions for the finished Back and Shoulders Workout"
    other = {"kind": "control", "id": 5, "name": whole[:40], "whole": whole, "box": [100, 90, 150, 140], "layer": 0, "within": [], "frames": []}
    assert elements(text("Maya"), other) == ["Maya / More actions for the finished {workout}"]


def test_a_page_without_an_entry_has_no_known_problems(known):
    assert known().verdict("Profile", problems(TWO_DATES[0])) == ("FAIL: cut Mon, Dec 1", True)


def test_a_known_problem_that_is_gone_is_listed_and_does_not_fail(known):
    k = known()
    assert k.verdict("Home", problems(TWO_DATES[0])) == ("known 1", False)
    assert k.fixed == ["'Home' cut \"#\" (1 fewer)"]  # Feed was not judged


def test_an_update_writes_only_the_pages_of_the_run(known):
    k = known(update=True)
    assert k.verdict("Profile", problems(*TWO_DATES)) == ("known 2", False)
    k.verdict("Home", [])
    k.save()
    assert known().pages == {"Feed": [{"kind": "broken", "element": "Bench Press", "count": 1}],
                             "Profile": [{"kind": "cut", "element": "#", "count": 2}]}


def dead_elements(pages):
    """The recorded elements that no text can have any more. An overlap is named after two texts, each shortened by itself."""
    def names(e):
        return e["element"].split(" / ") if e["kind"] == "overlap" else [e["element"]]
    return [e["element"] for entries in pages.values() for e in entries if any(bigtext.element_of(n) != n for n in names(e))]


def test_the_known_list_has_no_dead_entries():
    pages = bigtext.Known().pages
    assert dead_elements(pages) == []
    for page, entries in pages.items():
        state = next((s for s in SCREENS if s["name"] == page), None)
        assert state and bigtext.page_name(state, SCREENS) == page, page
        for e in entries:
            assert e["kind"] in ("cut", "overlap", "broken", "narrow", "sideways") and e["count"] > 0


def test_a_long_overlap_is_no_dead_entry_but_one_with_a_dead_half_is():
    def dead(kind, element):
        return dead_elements({**bigtext.Known().pages, "Made up": [{"kind": kind, "element": element, "count": 1}]})
    bench, press = "Barbell Bench Press on the bench", "Dumbbell Incline Press seated"
    [pair] = elements(text(bench), text(press, [(100, 110, 200, 146)], id=2))
    assert pair == f"{bench} / {press}" and len(pair) > 40
    assert dead("overlap", pair) == []
    for kind, element in [("overlap", f"{bench} / 3 sets"), ("overlap", f"3 sets / {press}"), ("cut", pair)]:
        assert dead(kind, element) == [element]


def test_states_that_show_the_same_thing_share_one_check():
    a = {"name": "A", "path": "/", "steps": [("click", "More")]}
    assert bigtext.page_name({**a, "name": "B", "steps": [("wait", 9), ("click", "More"), ("scroll", "#x")]}, [a]) == "A"
    held = {**a, "name": "A held", "steps": [*a["steps"], ("hold", "[data-part=plot]", 0.5)]}
    assert bigtext.page_name(held, [a, held]) == "A"
    b = {**a, "name": "B", "steps": []}
    assert bigtext.page_name(b, [a, b]) == "B"


def test_a_state_like_another_page_shares_its_known_problems_and_no_more(tmp_path, monkeypatch):
    monkeypatch.setattr(bigtext, "KNOWN_FILE", tmp_path / "known.json")
    bigtext.KNOWN_FILE.write_text(json.dumps({"Progress": [{"kind": "cut", "element": "Chest", "count": 1}]}))
    chest, back = ("cut", "Chest"), ("cut", "Back")

    def like(*found, page="Progress"):
        return bigtext.Known().verdict("Progress - areas", problems(*found), like=page)
    assert like(chest) == ("known 1", False)
    assert like(chest, back) == ("FAIL: cut Back", True)
    assert like(chest, chest)[1] and like(chest, page=None)[1]
    known = bigtext.Known()
    known.verdict("Progress - areas", [], like="Progress")
    assert known.fixed == []  # reported by Progress only
    update = bigtext.Known(update=True)
    update.verdict("Progress - areas", problems(chest, back), like="Progress")
    assert [e["element"] for e in update.pages["Progress - areas"]] == ["Back"]


def test_a_state_like_an_unknown_one_is_an_error():
    check_like([{"name": "A"}, {"name": "B", "like": "A"}])
    with pytest.raises(ValueError, match="unknown state: 'C'"):
        check_like([{"name": "A"}, {"name": "B", "like": "C"}])


# --- static pages ---

@pytest.fixture(scope="module")
def browser():
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch()
        yield b
        b.close()


def found(browser, body):
    ctx = browser.new_context(viewport={"width": bigtext.WIDTH, "height": 844})
    ctx.add_init_script(bigtext.BIG_FONT)
    page = ctx.new_page()
    style = "body{margin:0;padding:1rem;font:1rem/1.5 sans-serif} *{box-sizing:border-box} p{margin:0}" \
            ".row{display:flex} .cut{overflow:hidden;white-space:nowrap} .dots{text-overflow:ellipsis}"
    page.route("http://atlas.test/", lambda r: r.fulfill(content_type="text/html", body=f"<!doctype html><style>{style}</style>{body}"))
    page.goto("http://atlas.test/")
    got = bigtext.look(page)
    ctx.close()
    assert got["items"]
    return [(p["kind"], p["name"]) for p in bigtext.problems_of(got)]


ON_ICON = "<div style='position:relative;height:2rem'><svg width=48 height=48><rect width=48 height=48 /></svg>" \
          "<span style='position:absolute;top:0;%s'>3</span></div>"
RING = "<div style='position:relative;height:3rem'><svg width=96 height=96><circle cx=48 cy=48 r=40 /></svg>" \
       "<span style='position:absolute;%s'>4</span></div>"
CLEAN = "<h1 style='font-size:1.2rem'>Chest day</h1><p>Three sets of ten, then rest</p><button>Save</button>"


@pytest.mark.parametrize("body, want", [
    (CLEAN, []),
    ("<p class=cut style='width:5rem'>usual sets 4</p>", [("cut", "usual sets 4")]),
    ("<p>Chest day</p><p style='margin-top:-1.4rem'>Back day</p>", [("overlap", "Chest day")]),
    ("<p>Chest day</p><button style='position:absolute;left:4rem;top:1rem'>Go</button>", [("overlap", "Chest day"), ("overlap", "Go")]),
    ("<div style='width:4rem;overflow-wrap:anywhere'>Dumbbell</div>", [("broken", "Dumbbell")]),
    ("<p>Chest</p><div style='width:30rem'>Wide chart</div>", [("sideways", "Wide chart")]),
    ("<div style='width:2rem'>one two six ten</div>", [("narrow", "one two six ten")]),
    ("<input placeholder='Search all exercises' style='font:inherit;width:6rem'>", [("cut", "Search all exercises")]),
    ("<input value='Long Tuesday workout' style='font:inherit;width:6rem'>", [("cut", "Long Tuesday workout")]),
    ("<select style='font:inherit;width:4rem'><option>Barbell Bench Press</select>", [("cut", "Barbell Bench Press")]),
    # a number that is no badge (no background), and one that sticks out of its ring
    (ON_ICON % "left:1.25rem", [("overlap", "3")]),
    (RING % "left:2.75rem;top:.75rem", [("overlap", "4")]),
])
def test_each_kind_of_problem_on_a_small_page(browser, body, want):
    assert sorted(found(browser, body)) == sorted(want)


def test_the_real_cases(browser):
    split = "<div id=a style='width:1.1rem;overflow-wrap:anywhere'></div>" \
            "<script>for (const t of ['+', '2', '%']) a.append(document.createTextNode(t))</script>"  # as React writes it
    assert found(browser, split) == [("broken", "+2%")]
    assert found(browser, "<a href=x class='cut dots' style='display:block;width:2.8rem'>usual 4</a>") == [("cut", "usual 4")]
    name = "<div class=row><p style='width:24px;overflow-wrap:anywhere'>Bench Press</p><p>3 sets</p></div>"
    assert ("broken", "Bench Press") in found(browser, name)


@pytest.mark.parametrize("body", [
    "<span style='position:absolute;width:1px;height:1px;overflow:hidden;white-space:nowrap'>Only for readers</span>",
    "<a href=x class='cut dots' style='display:block;width:6rem'>Barbell Bench Press</a>",
    "<svg width=40 height=20><text x=0 y=15 font-size=30>Mon Tue Wed</text></svg>",
    "<div data-rwp style='height:2rem;overflow:hidden'><p>10</p><p>11</p><p>12</p></div>",
    "<div style='height:2000px'>Long page</div><nav style='position:fixed;left:0;top:1rem;background:#fff'>Home tab</nav>",
    "<div style='overflow-x:auto;white-space:nowrap'>Chest Back Shoulders Arms Legs</div>",
    "<div style='overflow-wrap:anywhere'>Supercalifragilisticexpialidocious</div>",
    "<div style='height:0;overflow:hidden'>Folded away</div>",
    # behind an open sheet
    "<div data-aria-hidden=true><p class=cut style='width:3rem'>Behind the sheet</p></div>",
    "<div inert><p class=cut style='width:3rem'>Behind the sheet</p></div>",
    ON_ICON % "left:1.25rem;background:#ccc",  # a badge
    RING % "left:1.2rem;top:.75rem",
    "<div style='position:relative'><input style='font:inherit;width:8rem'><span style='position:absolute;left:5rem;top:0'>lb</span></div>",
    "<input placeholder='Name' style='font:inherit;width:6rem'><input value='Push' style='font:inherit;width:6rem'>",
    "<input readonly value='https://example.com/invite/abc' style='font:inherit;width:6rem'>",
    "<div style='height:4rem;overflow-y:auto'><p>One</p><p>Two</p><p>Three</p><p>Four</p></div><p>Under the list</p>",
    "<div style='position:relative'><div id=s style='height:6rem;overflow-y:auto;padding-top:3rem'><p>One</p><p>Two</p><p>Three</p>"
    "<p>Four</p></div><button style='position:absolute;top:0;left:0'>Close</button></div><script>s.scrollTop = 90</script>",
])
def test_no_false_alarm(browser, body):
    assert found(browser, CLEAN + body) == []


# --- opening and judging a state ---

@pytest.fixture
def judge(browser, known, monkeypatch):
    """Runs the real run_bigtext on a static page: judge(body, update=False, **state) -> (index line, failed?). `judge.sizes`:
    (width, root font) of every page it looked at, `judge.shifts`: how far (ms) its clock was ahead, `judge.contexts`: the
    browser contexts it opened."""
    contexts, sizes, shifts, look = [], [], [], bigtext.look

    class Routed:
        def new_context(self, **kw):
            ctx = browser.new_context(**kw)
            ctx.route("http://atlas.test/**", lambda r: r.fulfill(content_type="text/html", body=f"<!doctype html>{judge.body}"))
            ctx.closed = False
            ctx.on("close", lambda c: setattr(ctx, "closed", True))
            contexts.append(ctx)
            return ctx

    def looked(page):
        sizes.append(tuple(page.evaluate("[innerWidth, getComputedStyle(document.documentElement).fontSize]")))
        shifts.append(page.evaluate("Date.now()") - dt.datetime.now().timestamp() * 1000)
        return look(page)
    monkeypatch.setattr(bigtext, "look", looked)

    def judge(body, update=False, others=(), in_run=False, **state):
        judge.body = body
        state = {"name": "Page", "path": "/", "user": None, "steps": [], **state}
        monkeypatch.setattr(atlas, "SCREENS", [state, *others])
        states = atlas.SCREENS if in_run else [state]
        return atlas.run_bigtext(Routed(), "http://atlas.test", state, {}, {}, {}, states, known(update=update))
    judge.sizes, judge.shifts, judge.contexts = sizes, shifts, contexts
    yield judge
    assert contexts and all(c.closed for c in contexts)


def test_a_state_is_judged_at_320_px_with_200_percent_text(judge):
    assert judge(CLEAN) == ("bigtext: pass", False)
    assert judge.sizes == [(320, "32px")]
    line, failed = judge("<p style='width:130px;overflow:hidden;white-space:nowrap'>Chest and back</p>")  # fits at 100%
    assert failed and line.startswith('bigtext: FAIL: "Chest and back" is cut off')


def test_a_redirect_is_judged_as_the_page_it_lands_on(judge):
    cut = "<p style='width:60px;overflow:hidden;white-space:nowrap'>%s</p>"
    body = "<script>history.replaceState(0, '', '/home')</script>" + cut % "Mon, Dec 1" + cut % "Thursday, January 12"
    home = {"name": "Home", "path": "/home", "user": None, "steps": []}
    log = {"name": "Log (redirect)", "path": "/log", "others": [home]}
    assert judge(body, **log) == ("bigtext: known 2", False)  # Home is not in this run
    line, failed = judge(body + cut % "Chest and back", **log)
    assert failed and "Chest and back" in line and "January" not in line
    assert judge(body, in_run=True, **log) == ("bigtext: n/a (redirect to /home, judged there)", False)
    assert judge(body, **{**log, "others": []})[1]  # a page that no state shows has no known problems


def test_an_update_opens_the_page_today_and_on_the_other_days(judge):
    assert judge(CLEAN, update=True) == ("bigtext: pass", False)
    assert judge.shifts == pytest.approx([0, *bigtext.other_days()], abs=60000)


def test_a_state_that_cannot_be_judged_fails(judge, monkeypatch):
    line, failed = judge("<svg width=20 height=20></svg>")
    assert (line, failed) == ("bigtext: FAIL: not judged, no text on the page", True)
    line, failed = judge(CLEAN, expect="dialog:rename")
    assert failed and line == "bigtext: FAIL: AssertionError: expected dialog 'rename' not visible"
    assert judge(CLEAN, expect="chest day") == ("bigtext: pass", False)
    monkeypatch.setattr(atlas, "run_steps", mock.Mock(side_effect=ValueError("no such button")))
    assert judge(CLEAN) == ("bigtext: FAIL: ValueError: no such button", True)


def test_an_error_while_looking_fails_today_and_is_counted_on_other_days(judge, monkeypatch):
    look, broken = bigtext.look, mock.Mock(side_effect=ValueError("page gone"))
    monkeypatch.setattr(bigtext, "look", broken)
    assert judge(CLEAN) == ("bigtext: FAIL: ValueError: page gone", True)
    broken.side_effect = lambda page: look(page) if broken.call_count == 2 else 1 / 0
    assert judge(CLEAN, update=True) == ("bigtext: pass (not opened on 2 other days)", False)


def test_only_the_missing_workout_may_log_a_404():
    ok = next(s for s in SCREENS if s["name"] == "Friend workout - not available")["console_ok"]
    assert re.search(ok, "Failed to load resource: the server responded with a status of 404 (Not Found)")
    assert not re.search(ok, "Failed to load resource: the server responded with a status of 500 (Internal Server Error)")


# --- the wiring ---

@pytest.fixture
def run(monkeypatch, tmp_path):
    """Runs atlas.main over two states without an app: {function name: mock}, the text of index.md."""
    fakes = {"run_back": [("flow", "pass", "pass")], "run_tap": ("tap: pass", False), "run_jump": ("jump: pass", False),
             "run_bigtext": ("bigtext: FAIL: x", True), "resolve_ids": {}, "lift_names": LIFTS, "login": {"access": "a", "refresh": "r"},
             "capture": {"errors": [], "error": None}}
    mocks = {name: mock.Mock(return_value=value) for name, value in fakes.items()}
    for name, fake in mocks.items():
        monkeypatch.setattr(atlas, name, fake)
    monkeypatch.setattr(atlas, "sync_playwright", mock.MagicMock())
    states = [s for s in SCREENS if s.get("back")][:1] + [s for s in SCREENS if atlas.back.is_overlay(s)][:1]
    monkeypatch.setattr(atlas, "SCREENS", states)

    def go(*args):
        monkeypatch.setattr(sys, "argv", ["atlas.py", "--out", str(tmp_path), *args])
        atlas.main()
        return mocks, (tmp_path / "index.md").read_text()
    return go


def test_a_light_390_run_checks_big_text_and_lists_what_fails(run):
    mocks, index = run()
    assert mocks["run_bigtext"].call_count == 2
    assert "- bigtext: FAIL: x" in index and "(bigtext)" in index


@pytest.mark.parametrize("args", [["--no-bigtext"], ["--width", "320"], ["--themes", "dark"]])
def test_other_runs_do_not_check_big_text(run, args):
    mocks, index = run(*args)
    assert not mocks["run_bigtext"].called and "bigtext" not in index


def test_no_back_skips_the_back_flows_and_the_overlay_closing(run):
    mocks, index = run()
    assert mocks["run_back"].called and mocks["capture"].call_args.kwargs["overlay_back"]
    mocks["run_back"].reset_mock()
    mocks, index = run("--no-back")
    assert not mocks["run_back"].called and not mocks["capture"].call_args.kwargs["overlay_back"]
    assert "- back: skipped (--no-back)" in index


def test_only_an_update_writes_the_known_list(run, known, monkeypatch):
    monkeypatch.setattr(atlas, "run_bigtext", lambda *a: a[-1].verdict(a[2]["name"], problems(TWO_DATES[0])))
    monkeypatch.setattr(atlas, "SCREENS", [{**atlas.SCREENS[0], "name": "Home"}, {**atlas.SCREENS[0], "name": "Profile"}])
    before = bigtext.KNOWN_FILE.read_text()
    index = run()[1]
    assert bigtext.KNOWN_FILE.read_text() == before
    assert index.count("remove from the known list: 'Home' cut") == 1 and "Profile (bigtext)" in index
    index = run("--update-bigtext-known")[1]
    assert sorted(known().pages) == ["Feed", "Home", "Profile"] and "(bigtext)" not in index
    with pytest.raises(SystemExit):
        run("--update-bigtext-known", "--width", "320")


@pytest.mark.parametrize("clip, found", [("hidden", []), ("visible", ["overlap"])])
def test_an_icon_that_its_box_cuts_away_is_in_nobodys_way(browser, clip, found):
    page = browser.new_page(viewport={"width": 320, "height": 600})
    page.set_content(f"<div style='overflow:{clip};height:10px'><svg width=40 height=40 style='display:block;margin-top:10px'>"
                     "<rect width=40 height=40 /></svg></div><p style='margin:0'>Bench Press</p>")
    assert [p["kind"] for p in bigtext.problems_of(bigtext.look(page))] == found
    page.close()


def test_the_page_sees_the_shifted_clock(browser):
    page = browser.new_page()
    page.add_init_script(bigtext.clock_js(8 * 86400000))
    page.goto("data:text/html,<p>x</p>")
    ahead = page.evaluate("[Date.now(), +new Date(), new Date(2020, 0, 1).getFullYear()]")
    now = dt.datetime.now().timestamp() * 1000 + 8 * 86400000
    assert abs(ahead[0] - now) < 60000 and abs(ahead[1] - now) < 60000 and ahead[2] == 2020
    page.close()


def test_a_dict_mock_patches_a_real_answer_and_replaces_only_a_404():
    import json
    from unittest.mock import Mock

    def answered(status, real):
        route = Mock()
        route.fetch.return_value = Mock(status=status, **{"json.return_value": real})
        atlas.fail_with({"comments": [1]})(route)
        sent = route.fulfill.call_args.kwargs
        return sent["status"] if "status" in sent else sent["response"].status, json.loads(sent["body"])
    assert answered(200, {"comments": [], "total": 3}) == (200, {"comments": [1], "total": 3})
    assert answered(404, {"detail": "Not found."}) == (200, {"comments": [1]})
    assert answered(500, {"detail": "Broken."})[0] == 500  # a real error is never hidden
