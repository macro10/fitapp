"""Big text check (loop-checks spec A2): at 320 px with the root font at 200% everything on a screen stays readable.

look(page) collects the facts about every text, icon and control; problems_of() judges them; Known.verdict() compares
the problems with the known ones of today's app.
"""
import collections
import datetime as dt
import json
import pathlib
import re
import zoneinfo

WIDTH = 320  # px
MIN_CHARS = 6  # a text column, and what is left of a text cut with an ellipsis, shows at least this many characters
DOTS = 2  # characters that an ellipsis takes the place of
SLACK = 2  # px a text may stick out sideways
TRIM = 0.2  # share of a line's height that is empty above and below its letters

# The problems today's app had when the check came in: {page_name: [{kind, element, count}]}, with some_days
# where today's count depends on the day. Written only by `atlas.py --update-bigtext-known`.
KNOWN_FILE = pathlib.Path(__file__).with_name("bigtext_known.json")
MONTHS = "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?"
DAYS = "Mon(?:day)?|Tue(?:s(?:day)?)?|Wed(?:nesday)?|Thu(?:rs(?:day)?)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?"
DATE = rf"(?:(?:{DAYS}),? )?(?:{MONTHS}) \d{{1,2}}\b(?:, \d{{4}})?"
TIMES = "|".join([  # every way the app writes a day, a week or an age
    rf"(?:Week of )?{DATE}(?: ?[–-] ?(?:{DATE}|\d{{1,2}}\b(?:, \d{{4}})?))?",
    rf"(?:{MONTHS}) \d{{4}}", MONTHS, DAYS, "[Tt]oday|[Yy]esterday|[Tt]omorrow", "(?:[Tt]his|[Ll]ast|[Nn]ext) (?:week|month|year)",
    r"(?:\d+|an?) (?:minute|hour|day|week|month|year)s? ago", r"\d+h \d\dm", r"\d+[mhdw]"])
CHANGING = re.compile(rf"(?<![\d.,])\b(?:{TIMES})\b|^(?:[Jj]ust )?now$|\d+(?:[.,:]\d+)*|(?<=\bGood )(?:morning|afternoon|evening)\b")
COUNTED = "minute|hour|day|week|month|year|workout|exercise|set|rep|PR|lift|draft|event|request|comment|friend|like|session"
PLURAL = re.compile(rf"((?:# (?:more )?(?:friend )?|^)(?:{COUNTED}))s\b")  # after its number, or a label under it
# The workouts that seed.py logs: which of them a card names changes from week to week.
SEEDED_WORKOUTS = (
    "Cardio Workout",
    "Back Workout", "Back and Shoulders Workout", "Chest Workout", "Chest and Back Workout",
    "Chest and Shoulders Workout", "Legs Workout",
)
ZONE = zoneinfo.ZoneInfo("America/New_York")  # of the seed and of the atlas browser

# Sets the root font before the page draws anything.
BIG_FONT = """
new MutationObserver((_, seen) => {
  if (!document.documentElement) return;
  document.documentElement.style.fontSize = '200%';
  seen.disconnect();
}).observe(document, { childList: true });
"""

def clock_js(ms):
    """Moves the page's clock by `ms`; timers run on as usual."""
    return """(() => { const Real = Date, now = () => Real.now() + %d;
      window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } };
    })()""" % ms


def other_days(now=None):
    """Clock shifts (ms) to the next Monday morning and the Sunday evening after it: a week's first and last screens."""
    now = now or dt.datetime.now(ZONE)
    monday = now.date() + dt.timedelta(days=7 - now.weekday())
    times = [dt.datetime.combine(monday, dt.time(8), ZONE), dt.datetime.combine(monday + dt.timedelta(days=6), dt.time(20), ZONE)]
    return [int((t - now).total_seconds() * 1000) for t in times]


# One item per run of text (React splits "+2%" into several text nodes), icon and visible control. Boxes are page
# coordinates [left, top, right, bottom]. Left out: hidden and sr-only things, skeletons, svg text, wheel pickers, the
# page behind a sheet. `layer`: the fixed or sticky bar an item is in: the page scrolls under those.
LOOK_JS = r"""
() => {
  for (const a of document.getAnimations()) if (a.effect?.getComputedTiming().endTime < Infinity) a.finish();
  for (const el of document.body.querySelectorAll('*')) if (el.scrollTop) el.scrollTop = 0;  // sheets: as they open
  const controls = 'button, a[href], input, select, textarea, [role=button], [role=switch], [role=tab]';
  const skip = 'script, style, noscript, .animate-pulse, [data-aria-hidden=true], [inert], [data-rwp-wrapper], [data-rwp]';
  const ids = new Map();
  const id = (el) => { if (!ids.has(el)) ids.set(el, ids.size + 1); return ids.get(el); };
  const css = (el) => getComputedStyle(el);
  const rem = parseFloat(css(document.documentElement).fontSize);
  const clean = (s) => s.trim().replace(/\s+/g, ' ');
  const clear = (color) => color === 'transparent' || /, 0\)$/.test(color);
  const box = (r) => [r.left + scrollX, r.top + scrollY, r.right + scrollX, r.bottom + scrollY];
  const up = (el, test) => { for (let e = el; e; e = e.parentElement) if (test(e)) return e; return null; };
  const layer = (el) => { const bar = up(el, (e) => ['fixed', 'sticky'].includes(css(e).position)); return bar ? id(bar) : 0; };
  const within = (el) => { const out = []; up(el, (e) => { if (e.matches(controls)) out.push(id(e)); return false; }); return out; };

  const frames = (el) => {  // the scrolling boxes `el` is in: outside them it is out of sight
    const out = [];
    up(el.parentElement, (e) => {
      if (e !== document.body && /auto|scroll/.test(css(e).overflowX + css(e).overflowY)) out.push({ id: id(e), box: box(e.getBoundingClientRect()) });
      return css(e).position === 'fixed';
    });
    return out;
  };

  // the boxes that cut what is in `el`: per axis up to the first one that scrolls, where the rest can be reached
  const clips = (el) => {
    const out = [], open = { x: true, y: true };
    let escapes = false;  // an absolute box is not cut by the unpositioned boxes around it
    for (let e = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const s = css(e);
      if (!(escapes && s.position === 'static')) {
        escapes = false;
        if (s.display !== 'inline' && s.display !== 'contents') {
          const r = e.getBoundingClientRect(), left = r.left + e.clientLeft, top = r.top + e.clientTop;
          for (const axis of ['x', 'y']) {
            const flow = axis === 'x' ? s.overflowX : s.overflowY;
            if (!open[axis] || flow === 'visible') continue;
            if (flow === 'auto' || flow === 'scroll') { open[axis] = false; continue; }
            out.push({ axis, from: axis === 'x' ? left + scrollX : top + scrollY,
                       to: axis === 'x' ? left + e.clientWidth + scrollX : top + e.clientHeight + scrollY,
                       ellipsis: axis === 'x' ? s.textOverflow === 'ellipsis' : !['none', ''].includes(s.webkitLineClamp) });
          }
        }
      }
      if (s.position === 'fixed') break;
      if (s.position === 'absolute') escapes = true;
    }
    if (open.x) out.push({ axis: 'x', from: 0, to: Math.max(innerWidth, document.documentElement.scrollWidth), ellipsis: false });
    return out;
  };

  const left = (b, cuts) => {  // what the cutting boxes leave of a box, or null
    const [x, y, r, d] = cuts.reduce(([x, y, r, d], c) => c.axis === 'x' ? [Math.max(x, c.from), y, Math.min(r, c.to), d]
      : [x, Math.max(y, c.from), r, Math.min(d, c.to)], b);
    return r - x > 1 && d - y > 1 ? [x, y, r, d] : null;
  };

  const runs = (el) => {  // neighbouring text nodes of el, as one text each
    const out = [];
    let run = null;
    for (const n of el.childNodes) {
      if (n.nodeType === 3) { if (!run) out.push(run = []); run.push(n); } else if (n.nodeType !== 8) run = null;
    }
    return out.filter((nodes) => /[\p{L}\p{N}]/u.test(nodes.map((n) => n.data).join('')));
  };
  const range = (nodes, from, to) => {
    const r = document.createRange();
    let at = 0, started = false;
    for (const n of nodes) {
      if (!started && from < at + n.length) { r.setStart(n, from - at); started = true; }
      if (to <= at + n.length) { r.setEnd(n, to - at); break; }
      at += n.length;
    }
    return r;
  };
  const lines = (r) => {  // one box per line
    const out = [];
    for (const c of r.getClientRects()) {
      if (c.width < 0.1) continue;
      const b = box(c), same = out.find((o) => Math.min(o[3], b[3]) - Math.max(o[1], b[1]) > (b[3] - b[1]) / 2);
      if (same) { same[0] = Math.min(same[0], b[0]); same[2] = Math.max(same[2], b[2]); } else out.push(b);
    }
    return out;
  };

  const items = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (el.closest(skip) || el.parentElement.closest('svg')) continue;
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const r = el.getBoundingClientRect(), s = css(el);
    const cuts = clips(el);
    if (cuts.some((c) => c.to - c.from <= 1)) continue;  // sr-only, or folded away
    const seen = left(box(r), cuts);
    const base = { layer: layer(el), within: within(el), frames: frames(el) };
    if (el.matches('svg, img')) {
      if (seen && r.width <= 3 * rem) items.push({ ...base, kind: 'icon', id: id(el), name: 'an icon', box: seen });
      continue;
    }
    const drawn = !clear(s.backgroundColor) || (parseFloat(s.borderTopWidth) > 0 && !clear(s.borderTopColor));
    const field = el.matches('input, select, textarea');
    if (el.matches(controls) && (field || drawn) && seen) {
      const whole = clean(el.getAttribute('aria-label') || el.textContent || el.placeholder || el.tagName);
      items.push({ ...base, kind: field ? 'field' : 'control', id: id(el), name: whole.slice(0, 40), whole, box: seen });
    }
    const typed = el.matches('input') && ['text', 'search', 'number', 'email', 'tel', 'url'].includes(el.type);
    const shown = el.matches('select') ? el.selectedOptions[0]?.text : typed && !el.readOnly ? el.value || el.placeholder : '';
    if (shown) {  // (not a read-only field: its text is there to copy) the browser cuts these by itself, without a box to ask
      const pen = document.createElement('canvas').getContext('2d');
      pen.font = s.font;
      const width = pen.measureText(shown).width, room = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
      items.push({ ...base, kind: 'value', id: id(el), text: clean(shown), width, room, box: box(r) });
    }
    if (el.matches('select, option, textarea')) continue;
    for (const nodes of runs(el)) {
      const text = nodes.map((n) => n.data).join(''), all = lines(range(nodes, 0, text.length));
      if (!all.length) continue;
      const broken = [];
      for (const m of text.matchAll(/[^\s\u200b\-\u2010\u2013\u2014\/]+/g)) {
        const parts = lines(range(nodes, m.index, m.index + m[0].length));
        if (parts.length > 1) broken.push({ word: m[0], lines: parts.length, width: parts.reduce((w, b) => w + b[2] - b[0], 0) });
      }
      const block = up(el, (e) => !['inline', 'contents'].includes(css(e).display)), b = css(block);
      const badge = up(el, (e) => css(e).position === 'absolute' && !clear(css(e).backgroundColor) && e.offsetWidth <= 3 * rem);
      items.push({ ...base, kind: 'text', id: id(el), text: clean(text), lines: all, broken, cuts, badge: !!badge,
                   control: !!el.closest(controls),
                   room: block.clientWidth - parseFloat(b.paddingLeft) - parseFloat(b.paddingRight) });
    }
  }
  const page = document.documentElement;
  let wide = null;
  if (page.scrollWidth > innerWidth) {
    for (const el of document.body.querySelectorAll('*')) {
      const right = el.getBoundingClientRect().right + scrollX;
      if (right <= innerWidth + 1 || el.closest('svg') !== null && !el.matches('svg')) continue;
      if (up(el.parentElement, (e) => e !== document.body && e !== page && css(e).overflowX !== 'visible')) continue;
      if (!wide || right >= wide.right) wide = { right, name: clean(el.getAttribute('aria-label') || el.textContent || el.tagName).slice(0, 200) };
    }
  }
  return { items, sideways: page.scrollWidth - innerWidth, wide: wide?.name || 'the page', content: innerWidth - 2 * rem };
}
"""


def look(page):
    return page.evaluate(LOOK_JS)


def letters(line):
    """The part of a line's box that its letters fill."""
    left, top, right, bottom = line
    trim = (bottom - top) * TRIM
    return [left, top + trim, right, bottom - trim]


def cut_of(item):
    """(characters still readable, all cut with an ellipsis?) of a text that its box cuts, or None."""
    cuts = []
    for c in item["cuts"]:
        a, slack = (0, SLACK) if c["axis"] == "x" else (1, 0.5)
        if any(line[a] < c["from"] - slack or line[a + 2] > c["to"] + slack for line in map(letters, item["lines"])):
            cuts.append(c)
    if not cuts:
        return None
    total = sum(r - l for l, _, r, _ in item["lines"])
    left = sum(max(0, r - l) for l, _, r, _ in map(lambda line: visible(line, cuts), item["lines"]))
    dots = all(c["ellipsis"] for c in cuts)
    shown = int(len(item["text"]) * left / total) - (DOTS if dots else 0)
    return max(0, shown), dots


def visible(line, cuts):
    """What the cutting boxes leave of a line (an empty box when its letters are cut in height)."""
    left, top, right, bottom = letters(line)
    for c in cuts:
        if c["axis"] == "x":
            left, right = max(left, c["from"]), min(right, c["to"])
        elif top < c["from"] - 0.5 or bottom > c["to"] + 0.5:
            right = left
    return [left, top, max(left, right), bottom]


def meant(item, shown, texts):
    """Whether an ellipsis may cut this text: the whole text is one tap away or elsewhere on the screen, and what is
    left still says something: enough characters, and no number among the lost ones."""
    reachable = item["control"] or texts.count(item["text"]) > 0
    return reachable and shown >= MIN_CHARS and not any(ch.isdigit() for ch in item["text"][shown:])


def overlaps(items):
    """[(text item, what it overlaps)], each pair once."""
    boxes = []
    for i in items:
        if i["kind"] == "text":
            boxes += [(visible(line, i["cuts"]), i) for line in i["lines"]]
        elif i["kind"] != "value":
            boxes.append((i["box"], i))
    boxes.sort(key=lambda b: b[0][1])
    out, seen = [], set()
    for n, (a, i) in enumerate(boxes):
        for b, j in boxes[n + 1:]:
            if b[1] >= a[3] - 1:
                break
            a_seen, b_seen = in_frames(a, i, j), in_frames(b, j, i)
            if any(min(a_seen[n + 2], b_seen[n + 2]) - max(a_seen[n], b_seen[n]) <= 1 for n in (0, 1)):
                continue
            text, other, inner, outer = (i, j, a, b) if i["kind"] == "text" else (j, i, b, a)
            if (id(text), id(other)) not in seen and clash(text, other, inner, outer):
                seen.add((id(text), id(other)))
                out.append((text, other))
    return out


def in_frames(box, item, other):
    """The part of an item's box that its scrolling boxes show, apart from those that `other` scrolls along in."""
    shared = {f["id"] for f in other["frames"]}
    for f in item["frames"]:
        if f["id"] not in shared:
            box = [*map(max, box[:2], f["box"][:2]), *map(min, box[2:], f["box"][2:])]
    return box


def clash(text, other, inner, outer):
    """Whether a text and another item whose boxes meet are in each other's way."""
    if text["kind"] != "text" or text is other or text["layer"] != other["layer"] or other["id"] in text["within"]:
        return False
    if other["kind"] == "icon" and text["badge"]:
        return False  # a count on an icon
    holds = outer[0] <= inner[0] and outer[1] <= inner[1] and outer[2] >= inner[2] and outer[3] >= inner[3]
    return not (holds and other["kind"] in ("icon", "field"))  # the number in a ring, the unit in a field


def named(names):
    """Finds one of these names (the longest that fits), or a longer name that only contains it (`longer`: "Decline Dumbbell Flyes")."""
    name = rf"(?:{'|'.join(map(re.escape, sorted(names, key=len, reverse=True)))})(?!\w)(?! ?[-(]| [A-Z])"
    return re.compile(rf"(?<!\w){name}|(?P<longer>(?:\b[A-Z][\w-]* |\band ){name})")


NAMES = {"{workout}": (frozenset(SEEDED_WORKOUTS), named(SEEDED_WORKOUTS))}  # and "{lift}", from use_lifts()


def use_lifts(names):
    """Sets the exercise names, those of the running app (atlas.lift_names): which of them a card names changes from week to week."""
    if not names:
        raise ValueError("no exercise names")
    NAMES["{lift}"] = (frozenset(names), named(names))


def unnamed(text):
    """A text with the lifts and workouts in it as {lift} and {workout}. One that is nothing but a name keeps it: lists show many
    of those, and each is a problem of its own."""
    if "{lift}" not in NAMES:
        raise RuntimeError("the big text check has no exercise names: call use_lifts() first")
    if any(text in names for names, _ in NAMES.values()):
        return text
    for word in ("{lift}", "{workout}"):
        text = NAMES[word][1].sub(lambda m: m[0] if m["longer"] else word, text)
    return text


def steady(text):
    """A text with numbers, dates, ages and the time of day, which change with the day and the seeded data, as #."""
    return PLURAL.sub(r"\1", CHANGING.sub("#", text))


def element_of(text):
    """A text as the known list names it."""
    return steady(unnamed(text))[:40]


def changes(*texts):
    """Whether one of these texts can read differently on another day, so that its count is a rough one. Asked of the whole
    text: its name in the known list is shortened. Not with a lift or workout in it: all lifts share one entry, so it counts strictly."""
    return any(steady(t) != t for t in texts) and all(unnamed(t) == t for t in texts)


def problems_of(got):
    """[{kind, name, element, changes, text, box}] of what look() found: one per element and kind. `element`: its name in the
    known list (for an overlap both names in alphabetical order, so that it does not depend on which one is higher), `changes`:
    whether that text (for an overlap one of the two) can read differently on another day, `box`: where it is on the page."""
    out = []

    def add(kind, name, text, item=None, element=None, other=""):
        lines = item and item.get("lines") or [item["box"] if item and "box" in item else [0, 0, WIDTH, 0]]
        box = [f(line[n] for line in lines) for n, f in enumerate((min, min, max, max))]
        out.append({"kind": kind, "name": name[:40], "element": element or element_of(name), "changes": changes(name, other),
                    "text": text, "box": box})
    if got["sideways"] > 1:  # 1 px is rounding
        add("sideways", got["wide"], f"the page scrolls sideways by {got['sideways']} px, up to \"{got['wide'][:40]}\"")
    texts = [i for i in got["items"] if i["kind"] == "text"]
    cut = {id(i): cut_of(i) for i in texts}
    whole = [i["text"] for i in texts if not cut[id(i)]]
    for i in texts:
        name = i["text"][:40]
        if cut[id(i)] and not (cut[id(i)][1] and meant(i, cut[id(i)][0], whole)):
            add("cut", i["text"], f"\"{name}\" is cut off after about {cut[id(i)][0]} of {len(i['text'])} characters", i)
        broken = [b for b in i["broken"] if b["width"] <= got["content"]]
        if broken:
            b = max(broken, key=lambda b: b["lines"])
            add("broken", i["text"], f"\"{b['word']}\" in \"{name}\" is broken over {b['lines']} lines", i)
        width = sum(r - l for l, _, r, _ in i["lines"]) / len(i["text"])  # of a character
        if len(i["lines"]) > 1 and len(i["text"]) > MIN_CHARS and i["room"] < MIN_CHARS * width:
            add("narrow", i["text"], f"\"{name}\" is in a column of {i['room']:.0f} px, about {i['room'] / width:.0f} characters", i)
    for i in got["items"]:
        if i["kind"] == "value" and i["width"] > i["room"] + SLACK:
            add("cut", i["text"], f"\"{i['text'][:40]}\" is cut off by its field ({i['width']:.0f} px in {i['room']:.0f} px)", i)
    for text, other in overlaps(got["items"]):
        what = f"\"{other['text'][:40]}\"" if other["kind"] == "text" else other["name"] if other["kind"] == "icon" \
            else f"the control \"{other['name']}\""
        add("overlap", text["text"], f"\"{text['text'][:40]}\" overlaps {what}", text,
            element=" / ".join(sorted(element_of(i["text"] if i["kind"] == "text" else unnamed(i.get("whole") or i["name"])[:40])
                                      for i in (text, other))),
            other=other.get("text") or other.get("whole") or other["name"])
    return out


def too_many(count, recorded, loose):
    """Whether a problem occurs too often to be the recorded one. `loose`, for texts that change with the day: how many of the
    seeded weeks and dates collide shifts from day to day, so only far more of them count."""
    return count > 2 * recorded and count >= recorded + 3 if recorded and loose else count > recorded


class Known:
    """The known problems, and what a run finds out about them. `fixed`: those that are gone or rarer than recorded."""

    def __init__(self, update=False):
        self.update, self.fixed = update, []
        self.pages = json.loads(KNOWN_FILE.read_text()) if KNOWN_FILE.exists() else {}

    def verdict(self, name, problems, other_days=(), like=None):
        """(text for index.md, failed?) of a page: fails on a problem that is not recorded, or on more of a recorded one (too_many).
        `other_days`: for an update, the page's problems on other days, which are recorded too.
        `like`: a page whose known problems are fine here too; only that page reports them as fixed."""
        borrowed = {(k["kind"], k["element"]): k["count"] for k in self.pages.get(like, [])}
        if self.update:
            days = [collections.Counter((p["kind"], p["element"]) for p in ps) for ps in (problems, *other_days)]
            most = {key: max(d[key] for d in days) for d in days for key in d}
            self.pages[name] = [{"kind": k, "element": e, "count": n, **({"some_days": True} if any(d[k, e] < n for d in days) else {})}
                                for (k, e), n in sorted(most.items()) if n > borrowed.get((k, e), 0)]
        some_days = {(k["kind"], k["element"]) for k in self.pages.get(name, []) if k.get("some_days")}
        own = {(k["kind"], k["element"]): k["count"] for k in self.pages.get(name, [])}
        recorded = {**borrowed, **own}
        found = collections.defaultdict(list)
        for p in problems:
            found[p["kind"], p["element"]].append(p["text"])
        loose = {(p["kind"], p["element"]) for p in problems if p["changes"]}
        new = [t for key, texts in found.items() if too_many(len(texts), recorded.get(key, 0), key in loose)
               for t in texts[recorded.get(key, 0):]]
        self.fixed += [f"'{name}' {kind} \"{element}\" ({n - len(found[kind, element])} fewer)" for (kind, element), n in own.items()
                       if len(found[kind, element]) < n and (kind, element) not in some_days]
        if new:
            return "FAIL: " + "; ".join(new), True
        return f"known {len(problems)}" if problems else "pass", False

    def save(self):
        """Writes the file: pages this run did not judge keep their entries."""
        pages = {name: known for name, known in sorted(self.pages.items()) if known}
        KNOWN_FILE.write_text(json.dumps(pages, indent=1, ensure_ascii=False) + "\n")


def page_name(state, states):
    """The first state in `states` that shows the same thing: same page and steps, apart from waiting, scrolling and holding a chart.
    They share one check and one entry in the known list."""
    def key(s):
        steps = [st for st in s["steps"] if st[0] not in ("wait", "scroll", "hold")]
        return json.dumps([steps] + [s.get(k) for k in ("path", "user", "draft", "storage", "nav_state", "mock")], sort_keys=True)
    return next(s["name"] for s in states if key(s) == key(state))
