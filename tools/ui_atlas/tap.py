"""Tap check for the UI atlas (atlas.py runs it once per state, light theme, in touch pages).

Every element that looks tappable (a LinkCard/LinkRow/SurfaceLink opener: `data-tap`, the shared chevron
`data-chevron`, or the press-self class of components/ui/link-card.jsx) is tapped, each in a fresh page that shows
the state. The tap must open a page (URL change), open a sheet/dialog/menu, or run its action (the page text
text changes, ignoring text that changed by itself in two samples ~300 ms apart before the tap). Back (history back
after a page, Escape after an overlay) must return to the same screen and scroll, as back.py judges it. Taps are deduped
by role + name pattern (digits as #), a press container and the tap surface inside it count once, at most LIMIT per
state (the rest are listed as "not tapped"), and names that sound destructive are never tapped. Any element with a
React onClick that isn't a button, link or tap surface fails, once per page (sheet-open states don't repeat it).
"""
from urllib.parse import urlparse
import re
from collections import Counter

import back

LIMIT = 8
DESTRUCTIVE = re.compile(r"\b(delete|remove|leave|log ?out|reset)\b", re.I)

# Marks each candidate with data-atlas-tap=<n> and returns [{i, role, name}] in document order. With an overlay
# open, only its own elements count (the page behind is inert).
COLLECT = """() => {
  const over = [...document.querySelectorAll('[role=dialog],[role=alertdialog],[role=menu]')]
    .filter(e => e.getClientRects().length).pop();
  const root = over || document.body;
  const opener = e => e.closest('a,button,[role=button],[role=link]');
  const found = new Set();
  for (const e of root.querySelectorAll('[data-tap], [class*="active:bg-muted/60"]')) found.add(e);
  for (const c of root.querySelectorAll('[data-chevron]')) {
    const surface = c.parentElement;
    const inner = surface && surface.querySelector('[data-tap]');
    if (!inner) found.add(opener(c) || surface);
  }
  const list = [...found].filter(e => e && e.getClientRects().length)
    .sort((a, b) => a.compareDocumentPosition(b) & 2 ? 1 : -1);
  const lines = s => (s || '').split('\\n').map(t => t.trim()).filter(Boolean);
  const text = e => e ? lines(e.getAttribute('aria-label') || e.innerText)[0] || '' : '';
  const out = [];
  for (const e of list) {
    const tag = e.tagName.toLowerCase();
    const role = e.getAttribute('role') || (tag === 'a' ? 'link' : tag === 'button' ? 'button' : tag);
    const title = e.querySelector('h1,h2,h3,h4') || e.querySelector('[class*="font-semibold"]')
      || e.querySelector('[class*="font-medium"]');
    e.setAttribute('data-atlas-tap', out.length);
    out.push({ i: out.length, role, label: e.getAttribute('aria-label') || '',
               link: e.matches('a,[data-tap]') ? '' : text(e.querySelector('a,[data-tap]')), title: text(title),
               lines: lines(e.innerText).slice(0, 4), outer: list.some(o => o !== e && e.contains(o)) });
  }
  return out;
}"""

OK_CLICK = ("a,button,input,select,textarea,label,summary,[data-tap],[role=button],[role=link],[role=tab],"
            "[role=menuitem],[role=menuitemradio],[role=menuitemcheckbox],[role=option],[role=switch],[role=radio],"
            "[role=checkbox],[role=slider],"
            # A pointer aid (e.g. BodyMap near-tap) is fine only around real buttons that keyboard/SR users get.
            "[data-tap-aid]:has([role=button]),"
            # ... or next to them (e.g. the How to picture, a shortcut for the picture buttons below it).
            "[data-tap-aid]:has(~ * button),[data-tap-aid]:has(~ * [role=button]),"
            # ... or right after an aid that holds them (e.g. BodyMap's back figure: its groups are buttons on the front one).
            "[data-tap-aid]:has([role=button]) + [data-tap-aid]")

# Visible elements whose React props carry an onClick but which aren't buttons, links or tap surfaces.
STRAYS = """ok => {
  const OVERLAY_ROOTS = '__OVERLAY_ROOTS__';
  const out = [];
  for (const e of document.querySelectorAll('body *')) {
    const k = Object.keys(e).find(k => k.startsWith('__reactProps$'));
    if (!k || !e[k] || typeof e[k].onClick !== 'function' || e.matches(ok) || !e.getClientRects().length) continue;
    const text = (e.getAttribute('aria-label') || e.innerText || '').split('\\n').map(s => s.trim()).find(Boolean) || '';
    const cls = e.getAttribute('class') || '';
    out.push({ tag: e.tagName.toLowerCase(), name: text.slice(0, 40), cls: cls.slice(0, 40), fullCls: cls,
               overlay: e.matches(OVERLAY_ROOTS), chart: !!e.closest('.recharts-wrapper') });
  }
  return out;
}"""

# Only the overlay roots themselves (their onClick closes them); elements inside a sheet are checked like any other.
OVERLAY_ROOTS = "[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[data-radix-popper-content-wrapper]"
STRAYS = STRAYS.replace("__OVERLAY_ROOTS__", OVERLAY_ROOTS)

TEXT = "document.body.innerText"


def pattern(cand):
    """Role + name with every number as #: "link:week of dec #" for all the week rows."""
    return f"{cand['role']}:" + re.sub(r"\d+(?:[.,:]\d+)*", "#", cand["name"]).strip().lower()


def name_of(cand):
    """A candidate's name: its aria-label, the link inside it, its title, else its first line (not a chip before it)."""
    return (cand.get("label") or cand.get("link") or cand.get("title") or next(iter(cand.get("lines") or []), ""))[:60]


def pick(cands, limit=LIMIT):
    """(to tap, skipped destructive names, names not tapped over `limit`): one per role + name pattern; a container
    holding another candidate (a press surface around its SurfaceLink) is the same tap and is left out."""
    seen, out, skipped, capped = set(), [], [], []
    for c in cands:
        if c.get("outer"):
            continue
        if DESTRUCTIVE.search(c["name"]):
            skipped.append(c["name"])
            continue
        key = pattern(c)
        if key in seen:
            continue
        seen.add(key)
        (out if len(out) < limit else capped).append(c)
    return out, skipped, [c["name"] for c in capped]


def _norm(line):
    return re.sub(r"\d+", "#", line)


def caused_change(before1, before2, after):
    """Did the text change because of the tap? Lines that changed between the two samples before it (a timer, a
    relative time) and lines shaped like them (digits as #) are ignored; the rest must differ from the second sample."""
    l1, l2 = [s.strip() for s in before1.splitlines()], [s.strip() for s in before2.splitlines()]
    noisy = {_norm(s) for s in set(l1) ^ set(l2)}

    def stable(lines):
        return Counter(s for s in lines if s and _norm(s) not in noisy)
    return stable(l2) != stable(s.strip() for s in after.splitlines())


def new_strays(seen, page_key, probs):
    """The strays not yet reported for this page (`seen`: page -> set, kept across its states)."""
    done = seen.setdefault(page_key, set())
    out = [p for p in probs if p not in done]
    done.update(probs)
    return out


def outcome(mark, now, text_changed):
    """What a tap did: "page" (URL), "overlay" (a sheet/dialog/menu opened), "action" (the page changed) or None."""
    if now["url"] != mark["url"]:
        return "page"
    if now["overlay"] > mark["overlay"]:
        return "overlay"
    return "action" if text_changed else None


def back_problems(mark, now):
    """judge() for a state that may itself be an overlay: back must leave exactly the overlays it found."""
    probs = back.judge(mark, {**now, "overlay": max(0, now["overlay"] - mark["overlay"])})
    if now["overlay"] < mark["overlay"]:
        probs.append("its sheet/dialog is gone after back")
    return probs


def is_backdrop(cls):
    """An overlay backdrop: covers the screen (fixed inset-0); its onClick closes the overlay."""
    words = cls.split()
    return "fixed" in words and "inset-0" in words


def stray_problems(strays):
    """Overlay roots, backdrops and Recharts internals (read-only) are exempt; other svgs are checked."""
    return [f"{s['name'] or s['cls'] or s['tag']}: onClick on a <{s['tag']}>, not a button/link/LinkCard/LinkRow"
            for s in strays
            if not (s.get("overlay") or s.get("chart") or s.get("backdrop") or is_backdrop(s.get("fullCls", "")))]


def replaced(mark, now):
    """A page change that replaced the entry (ADR 0009 redirects): same history idx and length, so back can't return."""
    return now.get("idx") == mark.get("idx") and now.get("len") == mark.get("len")


def collect(page):
    cands = page.evaluate(COLLECT)
    for c in cands:
        c["name"] = name_of(c)
    return cands


def strays(page):
    return stray_problems(page.evaluate(STRAYS, OK_CLICK))


def find(page, cand):
    """The same element in a fresh page: the first candidate with the same role and name."""
    for c in collect(page):
        if (c["role"], c["name"]) == (cand["role"], cand["name"]):
            return page.locator(f"[data-atlas-tap='{c['i']}']").first
    return None


SKELETON_DEMO_PATHS = ("/dev/components",)


def back_skeletons(most, mocks, url=""):
    """Placeholders after back count only where the page had an answer to keep: a mocked error has none, it asks again.
    The dev gallery (/dev/components) shows skeleton demos by design."""
    path = urlparse(url).path.rstrip("/")
    if path in SKELETON_DEMO_PATHS or any(isinstance(status, int) and status >= 400 for _, status in mocks):
        return 0
    return most


def tap_one(page, cand, mocks=()):
    """Problems of tapping one candidate in a page showing the state ([] = pass). `mocks`: the state's (glob, status)."""
    target = find(page, cand)
    if target is None:
        return ["not found in a fresh page"]
    target.scroll_into_view_if_needed(timeout=4000)
    back.uncover(target)
    back.settle_scroll(page)
    hist = "history.length"
    before1 = page.evaluate(TEXT)
    page.wait_for_timeout(300)
    mark, before2 = {**back.snap(page), "len": page.evaluate(hist)}, page.evaluate(TEXT)
    target.click(timeout=4000)
    page.wait_for_timeout(900)
    now = {**back.snap(page), "len": page.evaluate(hist)}
    did = outcome(mark, now, caused_change(before1, before2, page.evaluate(TEXT)))
    if did is None:
        return ["tap did nothing (no page, sheet or change)"]
    if did == "action" or (did == "page" and replaced(mark, now)):
        return []
    if did == "page":
        page.go_back(timeout=4000)
    else:
        page.keyboard.press("Escape")
    most = back.skeletons(page)
    page.wait_for_timeout(500)
    return [f"back after {did}: {p}" for p in back_problems(mark, {**back.snap(page), "skeletons": back_skeletons(most, mocks, page.url)})]


def summary(passed, probs, skipped=(), capped=()):
    """The index line: "tap: pass 5 | fail: Squat: tap did nothing (skipped: Delete) (not tapped: 2: A, B)"."""
    text = f"tap: pass {passed}" + "".join(f" | fail: {p}" for p in probs)
    text += f" (skipped: {', '.join(skipped)})" if skipped else ""
    return text + (f" (not tapped: {len(capped)}: {', '.join(capped)})" if capped else "")
