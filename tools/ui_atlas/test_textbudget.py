"""Text budget check (textbudget.py): what counts as a line and a word of a card, and when a state fails."""
import pathlib
import sys

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import textbudget  # noqa: E402

STYLE = """<style>
body { margin: 0; font: 16px/24px sans-serif; width: 390px; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }
.card { padding: 10px; margin: 10px; }
.clamp { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 1; overflow: hidden; }
</style>"""


@pytest.fixture(scope="module")
def page():
    sync_api = pytest.importorskip("playwright.sync_api")
    with sync_api.sync_playwright() as p:
        browser = p.chromium.launch()
        yield browser.new_page(viewport={"width": 390, "height": 800})
        browser.close()


def counted(page, body):
    """The counted surfaces without `titled` (has a real heading), which has its own test."""
    page.set_content(STYLE + body)
    return [{k: v for k, v in c.items() if k != "titled"} for c in textbudget.count(page)]


def card(heading="Card", lines=1, words=1, kind="card", overlay=False, **more):
    return {"kind": kind, "heading": heading, "lines": lines, "words": words, "overlay": overlay, **more}


def test_lines_and_words_of_a_card(page):
    got = counted(page, '<div data-card class="card"><h2>Weekly goal</h2><p>2 of 3 days</p></div>')
    assert got == [card("Weekly goal", lines=2, words=6)]


def test_a_wrapped_paragraph_counts_every_line(page):
    got = counted(page, '<div data-card class="card" style="width: 100px"><p>one two three four five six seven eight</p></div>')
    assert got[0]["words"] == 8
    assert got[0]["lines"] >= 3


def test_text_side_by_side_is_one_line(page):
    got = counted(page, '<div data-card class="card" style="display: flex; gap: 8px; align-items: baseline">'
                        '<b style="font-size: 30px">185</b><span>lb</span><span style="font-size: 12px">Dec 8</span></div>')
    assert (got[0]["lines"], got[0]["words"]) == (1, 4)


def test_text_nobody_sees_is_not_counted(page):
    got = counted(page, '<div data-card class="card"><h2>Bench Press</h2>'
                        '<span class="sr-only">Heaviest set, a new record</span>'
                        '<span aria-hidden="true" class="sr-only">hidden twice</span>'
                        '<span style="display: none">gone</span>'
                        '<span style="visibility: hidden">kept space</span>'
                        '<span style="opacity: 0">see through</span>'
                        '<span style="display: inline-block; width: 0; height: 0; overflow: hidden">no size</span>'
                        '<svg width="50" height="20"><text x="0" y="15">Mon</text></svg>'
                        '<p>·</p></div>')
    assert got == [card("Bench Press", lines=2, words=2)]


def test_visible_aria_hidden_text_counts(page):
    """The app's cards show their text aria-hidden and give screen readers one sr-only label instead."""
    got = counted(page, '<div data-card class="card"><h2 aria-hidden="true">Back</h2>'
                        '<p aria-hidden="true">135 lb <span aria-hidden>Landmine Press</span></p>'
                        '<span class="sr-only">Back workout, heaviest Landmine Press yet, 135 lb</span></div>')
    assert got == [card("Back", lines=2, words=5)]


def test_clamped_lines_are_not_counted(page):
    got = counted(page, '<div data-card class="card" style="width: 100px">'
                        '<p class="clamp">one two three four five six seven eight</p></div>')
    assert got[0]["lines"] == 1


def test_nested_card_text_counts_for_the_innermost(page):
    got = counted(page, '<div data-card class="card"><h2>Best lifts</h2>'
                        '<div data-card-row><a>Squat</a><p>225 lb</p></div>'
                        '<div data-card class="card"><p>Inner card text</p></div></div>')
    assert got == [card("Best lifts", lines=1, words=2), card("Squat 225 lb", lines=2, words=3, kind="row"),
                   card("Inner card text", lines=1, words=3)]


def test_hand_built_card_look_and_sheet_cards(page):
    got = counted(page, '<div class="bg-card border card"><p>Chest</p></div>'
                        '<div role="dialog"><div data-card class="card"><p>Sheet text</p></div></div>'
                        '<div data-card class="card"></div><p>Plain page text</p>')
    assert got == [card("Chest"), card("Sheet text", words=2, overlay=True)]


def test_page_behind_an_open_sheet_is_not_counted(page):
    got = counted(page, '<div aria-hidden="true" data-aria-hidden="true"><div data-card class="card"><p>Behind</p></div></div><div inert><div data-card class="card"><p>Inert</p></div></div>')
    assert got == []


# --- the budget decision ---

LINES, WORDS = textbudget.BUDGET["card"]
ROW_LINES, ROW_WORDS = textbudget.BUDGET["row"]


def test_a_card_at_the_budget_passes_and_one_over_fails_with_heading_and_counts():
    assert textbudget.over("Progress", [card(lines=LINES, words=WORDS)]) == []
    assert textbudget.over("Progress", [card("Chest + Back", lines=LINES + 1, words=9)]) == [
        f'card "Chest + Back": {LINES + 1} lines / 9 words (card budget {LINES} / {WORDS})']
    assert len(textbudget.over("Progress", [card(lines=1, words=WORDS + 1)])) == 1


def test_rows_have_their_own_budget():
    assert ROW_LINES < LINES
    assert textbudget.over("Progress", [card(kind="row", lines=ROW_LINES, words=ROW_WORDS)]) == []
    assert len(textbudget.over("Progress", [card(kind="row", lines=ROW_LINES + 1)])) == 1


def test_text_by_nature_is_allowed():
    big = dict(lines=LINES + 9, words=WORDS + 90)
    assert textbudget.over("Progress", [card(overlay=True, **big)]) == []
    assert textbudget.over("Dev - components cards", [card(**big)]) == []
    assert textbudget.over("Exercise detail", [card("How to", titled=True, **big)]) == []
    assert len(textbudget.over("Exercise detail", [card("How many", titled=True, **big)])) == 1


def test_comments_are_peoples_own_words(page):
    words = "<p>" + "word " * 40 + "</p>"
    page.set_content(STYLE + f'<div class="bg-card border"><ul><li data-comment="1">{words}</li><li>{words}</li></ul></div>')
    comment, other = textbudget.count(page)
    assert textbudget.over("Friend workout", [comment]) == []
    assert len(textbudget.over("Friend workout", [other])) == 1
    assert "people's own words" in textbudget.report("Friend workout", [comment])[0][1]


def test_the_heading_allow_list_is_for_cards_with_a_real_heading_only(page):
    big = dict(lines=LINES + 9, words=WORDS + 90)
    assert len(textbudget.over("Feed", [card("How to", titled=False, **big)])) == 1
    assert len(textbudget.over("Feed", [card("Comments", kind="row", titled=True, **big)])) == 1
    page.set_content(STYLE + '<div data-card class="card"><h2>How to</h2><p>Lie down</p></div>'
                             '<div data-card class="card"><p>How to start</p></div>')
    assert [c["titled"] for c in textbudget.count(page)] == [True, False]


def test_no_allowed_state_part_is_dead():
    import screens
    names = [s["name"].lower() for s in screens.SCREENS]
    assert all(any(part in n for n in names) for part in textbudget.ALLOW_STATES)


def test_report_lists_every_card_and_sums_rows():
    md, bad = textbudget.report("Home", [card("Weekly goal", 2, 6), card("How to", 30, 200, titled=True),
                                         card("Squat", 1, 3, kind="row"), card("Bench Press", 1, 5, kind="row")])
    assert bad == []
    assert md == ["- text: pass", '  - "Weekly goal": 2 lines, 6 words',
                  f'  - "How to": 30 lines, 200 words (text by nature, card budget {LINES} / {WORDS})',
                  '  - 2 rows, largest "Bench Press": 1 lines, 5 words']


def test_report_names_the_budget_of_cards_over_or_near_it_and_of_named_surfaces():
    feed = textbudget.BUDGET["feed item"]
    md, bad = textbudget.report("Progress", [card("Far", 2, 6), card("Near", LINES - 1, 6), card("Wordy", 2, WORDS),
                                             card("Over", LINES + 1, 5), card("Noah", 1, 2, surface="feed item")])
    assert bad == [f'card "Over": {LINES + 1} lines / 5 words (card budget {LINES} / {WORDS})']
    assert [("budget" in line) for line in md[1:]] == [False, True, True, True, True]
    assert md[-1] == f'  - "Noah": 1 lines, 2 words (feed item budget {feed[0]} / {feed[1]})'


def test_report_of_a_state_over_budget_and_of_one_without_cards():
    md, bad = textbudget.report("Home", [card("Chest", LINES + 1, 5)])
    assert len(bad) == 1 and md[0] == "- text: FAIL: " + bad[0]
    assert textbudget.report("Sign in", []) == (["- text: no cards"], [])


def test_a_screen_with_text_but_no_card_and_no_row_gets_a_warning(page):
    page.set_content(STYLE + '<main><h1>Home</h1><div class="some-new-card-look"><p>Back 4.4k lb</p></div>'
                             '<span class="sr-only">not seen</span><span style="display: none">gone</span></main>')
    cards, words = textbudget.count(page), textbudget.page_words(page)
    assert (cards, words) == ([], 4)
    md, bad = textbudget.report("Home", cards, words)
    assert bad == [] and md[0] == "- text: no cards" and md[1].startswith("  - WARNING: 4 visible words")
    assert len(textbudget.report("Home", [card()], words=40)[0]) == 2  # cards found: no warning


def test_a_list_in_the_card_look_is_rows_not_one_card(page):
    items = "".join(f"<li>Exercise {i}</li>" for i in range(12))
    got = counted(page, f'<ul class="bg-card border">{items}</ul>'
                        f'<div class="bg-card border"><ul>{items}</ul></div>'
                        f'<div data-card class="card"><h2>Best lifts</h2><ul><li>Squat</li></ul></div>')
    assert [c["kind"] for c in got] == ["row"] * 24 + ["card"]
    weeks = counted(page, f'<div class="bg-card border"><div><ul class="divide-y">{items}</ul></div></div>')
    assert [c["kind"] for c in weeks] == ["row"] * 12
    assert got[-1] == card("Best lifts", lines=2, words=3)


def test_wheel_pickers_and_value_inputs_are_not_text(page):
    wheel = "".join(f"<div>{n}</div>" for n in range(170, 200, 5))
    got = counted(page, f'<div data-card class="card"><h2>Log weight</h2><div data-rwp-wrapper><div data-rwp>{wheel}</div></div>'
                        f'<div role="listbox"><div role="option">kg</div></div></div>')
    assert got == [card("Log weight", lines=1, words=2)]


def test_a_card_with_a_list_keeps_its_own_text_and_the_rows_theirs(page):
    words = " ".join(["word"] * 40)
    got = counted(page, f'<div class="bg-card border card"><h2>This week</h2><p>{words}</p>'
                        f'<ul><li>Mon Back</li><li>Tue Legs</li></ul><p>footer</p></div>'
                        f'<div class="bg-card border card"><h2>Weeks</h2><div><ul class="divide-y"><li>Dec 21</li></ul></div></div>')
    assert [(c["kind"], c["heading"], c["words"]) for c in got] == [
        ("card", "This week", 43), ("row", "Mon Back", 2), ("row", "Tue Legs", 2), ("card", "Weeks", 1), ("row", "Dec 21", 2)]
    assert len(textbudget.over("Recap", got)) == 1  # the 40 words have an owner again


# --- the app's own surfaces: found (no vacuous pass), each with its budget in every state ---

# Shapes of WorkoutListPage.jsx (li > LinkCard) and friends/FeedPage.jsx (li.border.bg-card); visible text is aria-hidden.
HOME_ROW = """<ul><li data-testid="workout-row"><div data-card class="relative rounded-2xl border bg-card card">
<div style="display: flex; gap: 12px; align-items: center"><span aria-hidden style="font-size: 11px; line-height: 12px">THU<br>24</span>
<div><a href="#"><span aria-hidden>Back</span></a>
<div><span>4.4k lb</span> <span aria-hidden>2</span><span class="sr-only">2 records</span></div></div></div></div></li></ul>"""
OLD_HOME_ROW = """<ul><li data-testid="workout-row"><div data-card class="relative rounded-2xl border bg-card card">
<a href="#">Back and Biceps Workout</a><p>Thu, Dec 24</p><p>5 exercises · 14 sets · 4.4k lb</p>
<p><span>Cardio</span> <span>+ 20 min cardio</span> <span>2 PRs</span></p></div></li></ul>"""
OLD_FEED_ITEM = """<ul><li data-testid="feed-item" class="overflow-hidden border bg-card card">
<p>Noah · Dec 23</p><h3>Push Day</h3><p>135 lb</p><p>Landmine Press, heaviest yet</p>
<p>Bench Press, Squat, Deadlift</p><p style="font-size: 12px">2 more records · 3 exercises · 8 sets · 11.2k lb</p></li></ul>"""
NEW_FEED_ITEM = """<ul><li data-testid="feed-item" class="overflow-hidden border bg-card card">
<p>Noah <span aria-hidden="true">Push</span><span class="sr-only">Push Day</span></p><p aria-hidden="true">135 lb</p>
<p><span aria-hidden="true">Landmine Press</span> <span aria-hidden="true">+2 more</span></p>
<p class="sr-only">Heaviest yet · 3 exercises · 8 sets · 11.2k lb</p></li></ul>"""


def test_the_counter_finds_the_home_row_and_the_feed_item_as_the_app_builds_them(page):
    got = counted(page, HOME_ROW + NEW_FEED_ITEM)
    assert [(c["kind"], c["surface"], c["lines"], c["words"]) for c in got] == [
        ("card", "home row", 2, 6), ("card", "feed item", 3, 8)]
    assert textbudget.over("Any state name", got) == []


def test_the_feed_item_from_before_card_text_fails(page):
    old = counted(page, OLD_FEED_ITEM)
    assert (old[0]["surface"], old[0]["lines"], old[0]["words"]) == ("feed item", 6, 24)
    lines, words = textbudget.BUDGET["feed item"]
    assert textbudget.over("Friend profile", old) == [f'feed item "Push Day": 6 lines / 24 words (feed item budget {lines} / {words})']


def test_the_home_row_from_before_card_text_fails(page):
    old = counted(page, OLD_HOME_ROW)
    assert (old[0]["surface"], old[0]["lines"], old[0]["words"]) == ("home row", 4, 19)
    assert len(textbudget.over("Renamed home state", old)) == 1


def test_named_surfaces_are_tighter_than_a_plain_card():
    assert set(textbudget.SURFACES) <= set(textbudget.BUDGET)
    assert all(textbudget.BUDGET[name] < textbudget.BUDGET["card"] for name in textbudget.SURFACES)
