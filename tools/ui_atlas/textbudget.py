"""Text budget check (card-text spec "Enforcement", ui-conventions rule 13): how much text a card may show.

count(page) measures every card surface of the open screen; report() turns that into index.md lines and the
cards over budget. All numbers and exceptions of the check live in this file.
"""
import re

# Card surfaces. `data-card` is set by the shared cards (ui/card.jsx InfoCard, ui/link-card.jsx LinkCard),
# `data-card-row` by LinkRow; `.bg-card.border` is the same look built by hand (Feed Item, Recap week card).
# Rows are the items of a list in the card look: a ul/ol with the look (exercise selector, logged sets, template
# picker) or one inside a hand-built surface. Text counts for the innermost surface, so a card with a list keeps
# its own heading and paragraphs and each row keeps its own text.
LIST = ".bg-card.border:not([data-card])"
CARD = f"[data-card], {LIST}"
ROW = f"[data-card-row], ul{LIST} > li, ol{LIST} > li, {LIST} > ul > li, {LIST} > ol > li, {LIST} ul.divide-y > li, {LIST} ol.divide-y > li"
# Inputs, not text to read: wheel pickers (every value of the wheel is in the DOM) and other value pickers.
SKIP = "[data-rwp-wrapper], [data-rwp], [role=listbox], [role=spinbutton], [role=slider]"
# Surfaces with a budget of their own, found by a selector that is on the surface in every state (never by state
# name). The first that matches wins.
SURFACES = {
    "feed item": "[data-testid=feed-item]",                 # friends/FeedPost.jsx
    "home row": "[data-testid=workout-row] [data-card]",    # WorkoutListPage.jsx
    "comment": "[data-comment]",                            # friends/CommentRow.jsx, its replies included
}

# (lines, words) a surface may show, just above the largest legitimate one measured on Dec 24 2026 (atlas in
# chunks, 390 px light, after card-text 02-07; every visible word counts, also aria-hidden ones).
BUDGET = {
    # max seen 9/34 in "Feed" (Iron Crew) and 6/35 in "Friend profile" (Lifts you both do) on Dec 24 2026
    "card": (10, 40),
    # max seen 2/12 in "Exercise detail - chart all" (session row) on Dec 24 2026; rows keep 3 lines
    "row": (3, 14),
    # max seen 7/20 in "Feed" on Dec 24 2026: own item with a record, a comment preview, "3 comments" and reaction
    # counts (5/14 without the comment). The item from before card-text (6/24) fails on words
    "feed item": (8, 23),
    # max seen 2/8 in "Home" (Legs row with cardio minutes) on Dec 24 2026; the old row was 4/19
    "home row": (3, 9),
    # the row budget, only to list long ones: never failed (ALLOW_SURFACES)
    "comment": (3, 14),
}

# Text by nature: never fail these, their counts are still listed.
# Cards inside an open sheet, dialog or menu are exempt as well (count() marks them `overlay`).
ALLOW_STATES = (  # substring of the state name, lower case
    "dev - ",     # component gallery: every variant side by side
)
ALLOW_HEADINGS = (  # regex on the real heading of a card (never a row, never a card without a heading)
    r"^how to\b",   # exercise instructions
    r"^comments?\b",
)
ALLOW_SURFACES = ("comment",)  # people's own words, up to 200 characters each: the app can't shorten them

# Runs in the page. A line = one row of visible text: boxes of text that sit under each other without overlapping.
# Only what a sighted user sees counts, so visible aria-hidden text counts (cards show text aria-hidden next to an
# sr-only label). Not counted: sr-only text, display none / hidden / transparent, text clipped away (line-clamp),
# zero-size boxes, the page behind an open sheet (Radix marks it data-aria-hidden; `inert`), text inside an svg (chart ticks belong to the visual) and inside an input (SKIP). Text of a nested surface counts for
# the innermost one only.
COUNT_JS = r"""
({ card, row, skip, surfaces }) => {
  const both = card + ', ' + row;
  const hidden = (el) => {
    if (getComputedStyle(el).visibility === 'hidden' || el.closest(skip)) return true;
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      if (e instanceof SVGElement || e.getAttribute('data-aria-hidden') === 'true' || e.hasAttribute('inert')) return true;
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.opacity === '0') return true;
      if (cs.position === 'absolute' && cs.overflow === 'hidden' && e.offsetWidth <= 1 && e.offsetHeight <= 1) return true;
    }
    return false;
  };
  const clips = (el, owner) => {
    const out = [];
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.overflowY !== 'visible' || cs.overflowX !== 'visible') out.push(e.getBoundingClientRect());
      if (e === owner) break;
    }
    return out;
  };
  const inside = (r, c) => {
    const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
    return x >= c.left && x <= c.right && y >= c.top && y <= c.bottom;
  };
  const found = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent.trim();
    const parent = n.parentElement;
    if (!text || !parent) continue;
    const owner = parent.closest(both);
    if (!owner || hidden(parent)) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const boxes = clips(parent, owner);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0 && boxes.every((c) => inside(r, c)));
    if (!rects.length) continue;
    const item = found.get(owner) || { rects: [], text: [] };
    item.rects.push(...rects.map((r) => [r.top, r.bottom]));
    item.text.push(text);
    found.set(owner, item);
  }
  const lines = (rects) => {
    let count = 0, last = -Infinity;
    for (const [top, bottom] of rects.sort((a, b) => a[1] - b[1])) {
      if (top >= last - 0.35 * (bottom - top)) { count += 1; last = bottom; }
    }
    return count;
  };
  return [...found].map(([owner, item]) => {
    const h = [...owner.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')]
      .find((e) => e.closest(both) === owner && !hidden(e) && e.textContent.trim());
    const text = item.text.join(' ').replace(/\s+/g, ' ');
    return {
      kind: owner.matches(card) ? 'card' : 'row',
      heading: (h ? h.textContent.trim().replace(/\s+/g, ' ') : text).slice(0, 48),
      titled: !!h,
      lines: lines(item.rects),
      words: text.split(' ').filter((w) => /[\p{L}\p{N}]/u.test(w)).length,
      overlay: !!owner.closest('[role=dialog],[role=alertdialog],[role=menu]'),
      ...Object.fromEntries(Object.entries(surfaces).filter(([, sel]) => owner.matches(sel)).slice(0, 1).map(([name]) => ['surface', name])),
    };
  });
}
"""


WORDS_JS = r"""
({ skip }) => {
  let words = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.textContent.trim() || el.closest(skip + ', svg, script, style, [data-aria-hidden=true], [inert]')) continue;
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 1 && r.height > 1) words += n.textContent.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  }
  return words;
}
"""


def count(page):
    """[{kind card|row, heading, titled, lines, words, overlay, surface (only for SURFACES)}] for every card surface with visible text."""
    return page.evaluate(COUNT_JS, {"card": CARD, "row": ROW, "skip": SKIP, "surfaces": SURFACES})


def page_words(page):
    """Visible words of the whole screen, in a card or not: tells a screen without cards from a counter that finds none."""
    return page.evaluate(WORDS_JS, {"skip": SKIP})


def exempt(state_name, card):
    """Why this card has no budget, or None."""
    if card.get("overlay"):
        return "in a sheet"
    if card.get("surface") in ALLOW_SURFACES:
        return "people's own words"
    if any(s in state_name.lower() for s in ALLOW_STATES):
        return "state allowed"
    if card["kind"] == "card" and card.get("titled") and any(re.search(p, card["heading"], re.I) for p in ALLOW_HEADINGS):
        return "text by nature"
    return None


def budget_name(card):
    """The BUDGET key of this card: its surface if it has one, else its kind."""
    return card.get("surface", card["kind"])


def near(card):
    """At the budget or one line / a fifth of the words under it: index.md shows the budget of these."""
    max_lines, max_words = BUDGET[budget_name(card)]
    return card["lines"] >= max_lines - 1 or card["words"] >= 0.8 * max_words


def is_over(card):
    max_lines, max_words = BUDGET[budget_name(card)]
    return card["lines"] > max_lines or card["words"] > max_words


def applied(card):
    return "{} budget {} / {}".format(budget_name(card), *BUDGET[budget_name(card)])


def over(state_name, cards):
    """The cards over their budget, as 'surface "heading": N lines / N words (which budget L / W)'."""
    return [f"{budget_name(c)} \"{c['heading']}\": {c['lines']} lines / {c['words']} words ({applied(c)})"
            for c in cards if is_over(c) and not exempt(state_name, c)]


def report(state_name, cards, words=0):
    """(index.md lines, cards over budget). Cards are listed one by one, rows as a count and their largest.
    `words` = page_words(): a screen that shows text but has no card and no row gets a warning line."""
    bad = over(state_name, cards)
    md = [f"- text: {'FAIL: ' + '; '.join(bad) if bad else 'pass'}"]

    def line(c, lead=""):
        notes = [n for n in (exempt(state_name, c), applied(c) if "surface" in c or near(c) else None) if n]
        return f"  - {lead}\"{c['heading']}\": {c['lines']} lines, {c['words']} words" + (f" ({', '.join(notes)})" if notes else "")

    md.extend(line(c) for c in cards if c["kind"] == "card")
    rows = [c for c in cards if c["kind"] == "row"]
    if rows:
        top = max(rows, key=lambda c: (c["lines"], c["words"]))
        md.append(line(top, f"{len(rows)} rows, largest "))
    if not cards:
        md[0] = "- text: no cards"
        if words:
            md.append(f"  - WARNING: {words} visible words but no card and no row found (check the selectors in textbudget.py)")
    return md, bad
