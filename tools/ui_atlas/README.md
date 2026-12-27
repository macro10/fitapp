# UI atlas

Screenshots of every page, sheet, dialog and menu of FitApp, plus a text index, so a Claude session can see the UI.

## Run
```bash
pip install -r tools/ui_atlas/requirements.txt && playwright install chromium
# app running on a fresh DB (e.g. fit-app start <slot> 8071), then once:
python tools/ui_atlas/seed.py --url http://127.0.0.1:8071      # user atlas + friends, API only
python tools/ui_atlas/atlas.py --url http://127.0.0.1:8071      # -> ui-atlas/ (git-ignored)
python tools/ui_atlas/atlas.py --only "feed,workout" --themes light --width 430
pytest tools/ui_atlas                                           # fails when a route or a sheet/dialog title has no state
```
Output: `ui-atlas/index.md`, `ui-atlas/sheets/NN.png` (6 states per sheet, labelled), `ui-atlas/shots/*.png` (full page;
the viewport when a sheet, dialog or menu is open, as the page behind is scroll-locked). A contact-sheet tile shows the
top of the page, or the open sheet/dialog/menu. A full run (no `--only`) clears `shots/` and `sheets/` first.
A failing state (a step fails, or its `expect` isn't visible) is listed as FAILED in index.md; the run goes on.

### Fast per-ticket runs
```bash
fit-app start <slot> 8071 --fast       # skips the frontend build when frontend/src, public, package*.json are unchanged
                                       # since the last build on that port; restores the database snapshot if there is one
python tools/ui_atlas/atlas.py --url http://127.0.0.1:8071 --snapshot --changed main   # or --changed A..B
```
- `--changed <range>` runs only the states the changed files touch (`affected.py`): each state covers the import closure
  of its route's entry page (ENTRIES), plus its `files` globs. App-level, backend (non-test), atlas.py/seed.py or unknown
  frontend changes select every state; tests, docs and .scratch select none. Like `--only`, it keeps other shots.
- `--snapshot` restores `/tmp/fit-snap-<port>-<key>.dump` (key = today's America/New_York date + every backend .py file but tests, migrations included + both seed scripts), or runs seed.py and
  saves one. `python tools/ui_atlas/snapshot.py save|restore --port N` by hand. A full branch-end run: no flags.
- A state whose steps click through to another page must list that page's files in `files=` (the closure stops at links).

## Adding a state
Add an entry to `screens.py` (name, route, path with `{ids}`, steps such as `("click", "more actions")`). A sheet, dialog
or menu state also needs `expect="dialog:rename workout"` (role:name regex; menu, alertdialog, tabpanel; no role = heading),
so a wrong click fails instead of capturing the page behind. `test_coverage.py` fails on a new App.jsx route, or a new
literal `SheetTitle`/`DialogTitle`/`AlertDialogTitle` text, that no state covers (`SKIP_TITLES` for justified exceptions).

## For a Claude session
1. Read `ui-atlas/index.md` first: path, how each state is reached, an accessibility outline, console errors, sideways scroll.
2. Then look at the contact sheets (`sheets/NN.png`) for the states you care about (index gives the sheet number).
3. Open a single `shots/*.png` only when you need the full page or detail.

## Back checks

Each state may have `back` flows (`BACK` in screens.py, logic in back.py): reach the page the way a user does (taps from Home),
scroll, `mark` it, open a child, go back. On back the page must show the same URL, heading and scroll (within a few px),
no skeletons, and add no history entry. `via` = other routes the flow passes; `--changed` picks the state when those change.
`xfail="07: ..."` = a known failure (reports/back-audit.md) and the ticket that fixes it: reported as `expected-fail`, not a failure.
A flow that scrolls right before a judged `mark` also runs from the bottom of that page: in a new tab with a fresh load, so
nothing visited earlier hides a page that comes back short. If the page scrolls less than 50 px, the window shrinks to 600,
500, then 400 px high. It has its own index line (`<flow>, at the bottom`) and its own known failure: `xfail_bottom="<numbers, reason>"`.
`xfail_bottom` covers only what back shows: a step error, or a new tab that lands on another URL or heading, always fails.
Every line shows the marked scroll (`marked home 900`). `scroll not tested (page fits)` = the flow meant to scroll but marked at
most 4 px, which is the tolerance: no failure, but no proof either. `marked e 466 (scroll not compared)` = the flow ends in
`same`, which checks URL and heading only: its pass says nothing about scroll, and it has no run at the bottom.
Flows run before the shots, each in a fresh light touch context; workouts they create are deleted again.
Overlay states (sheet/dialog/menu) check instead that Escape closes them and the page behind stays at its URL.
index.md: per state `- back: pass|fail: ..|expected-fail (07..): ..` or `back: n/a`; head line counts; a `fail` puts the state in Failed.

## Tap check

After the back flows, every state runs a tap check (`tap.py`; skip with `--no-tap`). Candidates are the tappable-looking
elements of the screen (or of the top open sheet): `[data-tap]` (LinkCard/LinkRow set `link` or `open`), surfaces with a
`[data-chevron]`, and the shared press class. Up to 8 per state, deduped by role + name (digits count as one), destructive
names skipped; a press container and the SurfaceLink inside it count once; candidates over the cap are listed as
`(not tapped: N: ...)`. One browser context per state; the state is opened again (goto + steps) before each tap. A tap
must open a page, open a sheet, or change the screen because of it (an action): the text is sampled twice ~300 ms apart
before the tap and lines that changed by themselves (timers, relative times) are ignored.
After a page, history back must return to the same screen and scroll; after a sheet, Escape must close it (sheets are no
history entries, ADR 0009). A React `onClick` on anything that is not a link, button, `role` element or `[data-tap]` is a
stray and fails (overlay roots, backdrops and `.recharts-wrapper` internals exempt; elements inside sheets are
checked), reported once per page, not again in each sheet-open state. index.md gets one line per state: `- tap: pass N | fail: <name>: <why> (skipped: ...)`; a failed state
is listed as `<label> (tap)`.

## Jump check

`jump.py`: data that arrives late must not move what the user already sees. On by default for light 390 runs, `--no-jump` skips it; index.md gets `- jump: pass | FAIL: ... | expected-fail (...) | n/a (...)`.

- Each page is opened with every GET under `/api/` held back. The answers are let in one endpoint at a time, always in the same order: profile first, then by path.
- Before the first answer and after each one the app's clock is moved on 1 s at a time until that changes nothing (at most 4 times), so timers and later fetches are seen too.
- A jump: visible text or a control that stays in the page and is more than 4 px higher or lower once the page is at rest again, also when it moves back later. Skeletons, "Loading…" lines, slide-ins and what is below the fold don't count. A change of only the query string is still the same screen.
- States that open the same page share one check. A redirect is judged where it lands, unless a state of this run with the same user, data and mocks opens that page.
- Known jumps are in `EXPECTED`: page, endpoint, an element that moves, measured px (+ is down), what moves. Another element, direction or endpoint fails, and so does a distance more than 10 px off; an entry whose distance depends on data (comments on a workout) has its own room in px as a third value. Every element is judged by itself, also when several have the same text. An entry whose jump is gone fails until it is removed.
- More than 40 endpoints: the state fails and the line names what was not judged.
- Not covered: what a state's steps load later (sheets); jumps that need another order of answers; moves before the first answer; timers over 1 s when nothing changes in between (a later answer may get the blame); a push undone within about 50 ms; a known push that first goes further than where it ends; rebuilt elements whose text is on the page more than once; a second block that pushes the same known element about as far after the same answer.
- About 3 s per page; states that share a page cost nothing.

## Text budget check

Every state at 390 px light also counts the text of its cards (`textbudget.py`; skip with `--no-text-budget`; other
widths and dark are not counted). A card is `[data-card]` (InfoCard, LinkCard) or the hand-built `.bg-card.border`
look, a row is `[data-card-row]` (LinkRow) or an item of a list in the card look (the list itself is a container
that keeps only its own text). A line is one row of visible text (text side by side is one line), a word has a
letter or digit. Everything a sighted user sees counts, also visible `aria-hidden` text. Not counted: sr-only text,
hidden, transparent or clamped-away text, svg text, wheel pickers and other value inputs, the page behind an open
sheet.

| Surface | Found by | Lines / words | Max seen (Dec 24 2026) |
| --- | --- | --- | --- |
| card | `[data-card]`, card look | 10 / 40 | 9 / 34 Feed "Iron Crew", 6 / 35 Friend profile "Lifts you both do" |
| row | `[data-card-row]`, list items | 3 / 14 | 2 / 12 Exercise detail session row, 3 / 11 comment row |
| Feed Item | `[data-testid=feed-item]` | 8 / 23 | 7 / 20 Feed, own item with record + comment preview |
| Home workout row | `[data-testid=workout-row] [data-card]` | 3 / 9 | 2 / 8 Home |

Named surfaces (`SURFACES`) are found by a selector, never by state name; Best lifts and friend lift rows have no
selector of their own and use the row budget. The numbers live in `BUDGET`, each with the state it was measured in.
Never failed, only listed: cards in a sheet, dialog or menu, the `Dev - ` states, "How to" and "Comments" cards
(cards with that real heading). index.md gets `- text: pass | FAIL: <surface> "<heading>": N lines / N words
(<surface> budget L / W) | no cards`, then one line per card (with its budget when it is a named surface, over, or
within 1 line / a fifth of the words of it) and a rows summary; a failed state is listed as `<label> (text)`. A
state with visible words but no card and no row gets `WARNING: N visible words but no card and no row found`:
expected for confirm dialogs, sheets, error and sign-in screens, otherwise a selector is missing. A new card over
the budget: shorten it (ui-conventions rule 13) before raising a number.

`--changed <range>` always adds uncommitted work (`git diff HEAD` + untracked files) to the range.

Runtime (Dec 22, Home 15 states / Progress 11, --snapshot, both themes): before (new context per tap) ~14 s/state with
tap vs ~6 without; after (one context per state) Home 10.1 s/state (152 s), Progress 11.3 s/state (124 s), Home
--no-tap 5.5 s/state (82 s). Changes to `tap.py` or `back.py` select all states in `--changed`.
