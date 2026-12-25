# UI conventions

The rules every screen follows. Check a change against its before/after atlas
contact sheets (`tools/ui_atlas/`). Numbers in "Best example" are atlas states.
Audit of where screens break them: `.scratch/ui-polish/audit.md`.

Look: match the Progress cards, green is the only accent, calm wording.

## 1. One sheet layout
Handle, title, optional one-line subtitle, close button, content, main action
pinned at the bottom. Every sheet and dialog uses it; no centered popups.
Confirmations keep the confirm layout: icon, question, consequence line, red
action, quiet Cancel (outlined), anchored to the bottom.
- Use: `ui/sheet.jsx`: `<SheetContent title subtitle footer>` for sheets (`SheetPinnedFooter` pins actions rendered deep in content, `sheetButtonClass` for their buttons), `ConfirmSheet` for confirms.
- Best example: "Workout - delete confirm"; "Propose a challenge" sheet.

## 2. Three heading levels
Page title, section label, item title. Home, Progress and Friends use the same
large title in the same place; pushed pages use only the top bar title (no
second big title repeating it below).
- Best example: "Progress" (tab title); "Weekly volume" (pushed top bar + subtitle).

## 3. One section label style
The small uppercase gray label above every group of content, on every page.
Not sentence-case gray, not a bold card title.
- Use: `ui/section-label` (ticket 05).
- Best example: "Exercise selector" (RECENT, ALL A-Z); "Workout summary" (LOGGED EXERCISES).

## 4. One stat style
Big number, small label under it, wherever a number is the point. Optional
small comparison line ("usually 18") under the label.
- Use: `ui/stat` (ticket 05).
- Best example: "Recap - last week" (Sets / Volume / Cardio trio).

## 5. Grouped rows for settings and choices
Rows in one rounded group (dividers, not a card per row) under a section label;
current value on the right; chevron when the row opens something.
- Use: `ui/grouped-rows` (ticket 04).
- Best example: "Recap" (Your weeks); "Exercise detail - how to sheet" key/value rows.

## 6. Long lists: 5 to 7 items, then "Show all"
Group by date or kind; show the newest 5-7; a tappable "Show all" opens the
rest. Never plain text like "and 2 more".
- Use: `ui/show-all-list` (ticket 05).
- Best example: none yet; target is the exercise page records and sessions.

## 7. Say each fact once per screen
One count, one volume, one Resume. Drop empty placeholder cards that only say
"nothing yet" when the section adds nothing.
- Best example: "Workout summary" (stats once, then PRs, then exercises).

## 8. Failures say what failed and offer Retry
Every load failure names what failed and has Retry. An empty state only when the
data really is empty; never show "No workouts yet" for a failed load.
- Best example: "Progress - API error" (per-card "Couldn't load ..." + Retry);
  "Feed - API error".

## 9. Red only on the final destructive step
Menus, rows and first steps stay neutral; only the confirm button that deletes
is red. Log out, Leave, Unfriend and other exits are quiet text or rows.
Removing a goal is destructive too: red.
- Best example: "Workout - actions menu" + "Workout - delete confirm"; "Crew" (Leave crew).

## 10. Touch, zoom and themes
Touch targets at least 44 px (`min-h-[44px]`), no sideways scroll at 320 px or
200% text, light and dark both checked. One Cancel style (outlined) and one
close button style in sheets; empty-state buttons the same width everywhere.
- Best example: "Body weight" light + dark pair (after the 320 px fix).

## 11. Gold = PR only, a rare accent
Green stays the app's one accent. Gold (`pr` token: #8A6514 light, #C9A55A dark,
both >= 4.5:1 on page and card) marks a Personal Record and nothing else, and only
through `ui/pr-mark.jsx`: the trophy icon and a short PR label ("PR", "2 PRs").
Never gold backgrounds, cards, borders, headings, buttons or large text; a PR chip
is neutral text on a barely-there tint (`prChip`). At most the PR items on a screen
are gold; names, values and headings beside them stay neutral.
- Best example: "Home" card "2 PRs" chip; the trophy line of a lift card ("Workout", "Workout summary").

## 12. Three card kinds
A card's look says whether it can be tapped, and the same look always behaves
the same (ADR 0010):
- **Link Card / Link Row** (`ui/link-card.jsx`): the whole surface is one link,
  named by its title, with the shared press feedback (`pressClass`) and a chevron
  (`chevron={false}` only where a list makes the chevron noise; the press stays).
  It opens an existing page or the stat detail sheet, never a new leaf page.
- **Info Card** (`ui/card.jsx` InfoCard, `Card` is its alias): facts only, no
  press, hover or chevron; never tappable. Lint blocks `onClick` on it.
- **Action Card**: an Info Card whose buttons are the only targets.
Inner actions of a Link Card (menu, Kudos) go in its `actions` slot: 44 px,
above the link, they never open the card. Don't build stretched links by hand
(lint blocks `after:inset-0` / `absolute inset-0` on links outside `components/ui`).
Badges and chips are never tappable and have no hover.
- Best example: "Dev - components cards".

## 13. Card text: ten rules
A card is read at a glance; what it can't say in a glance belongs on the screen behind it.
1. One headline and one supporting line per card.
2. A meta line holds two facts at most; the rest is on the detail screen.
3. Each fact once per card: no repeated lift names, per-row labels, or chips that
   repeat the meta line. Units once per card where rows share them.
4. Explanations live behind a tap (the stat detail sheet); a first-time hint shows once.
5. A visual that already says it (ring, bar, dots, trend) replaces the words.
6. Short names on cards (`utils/shortNames.js`): `shortLiftName(lift, { among })`
   gives "Bench Press" for "Barbell Bench Press - Medium Grip" (leading equipment
   word and trailing grip/stance dropped; the equipment word stays when one word
   would be left: "Barbell Squat"; custom exercises stay as typed). For a list,
   pass `among` = every lift shown together: lifts that would share a short name
   keep the equipment word and lose only the grip ("Barbell Bench Press" beside
   "Dumbbell Bench Press"), and keep their full names only when those still match. And
   `shortWorkoutTitle(name)` gives "Back + Shoulder" for an auto-generated
   "Back and Shoulder Workout" (a renamed workout stays as typed). The full name
   stays on the exercise page title, in the exercise selector, in search and in
   accessible names.
7. Each fact appears once on a screen (not only once per card).
8. Controls used on every set stay on screen; controls used now and then go behind
   one More control.
9. A badge on every row says nothing: mark only the row that stands out (session
   rows: one trophy, on the best session shown, `markBest` in `ui/session-history`).
10. A sheet answers one question; a second question gets its own row that opens its
    own sheet.
Text taken off a card stays in its accessible name where it carried meaning
(record kind, cardio minutes, "New this week").
- Best example: "Dev - components short names" for rule 6; "Dev - components session history"
  (one-line session rows: `utils/setsLine.js` folds equal sets to "3 × 8 @ 195", the unit sits
  once in the column header) for rules 7 and 9. The cards of the
  approved mockups (Feed workout card, exercise page "Next time" and bests, Home
  workout card, Progress weekly goal / strength goal / best lifts, friend profile
  "Lifts you both do") become the examples for rules 1-5 as their tickets land
  (card-text 02-08); their atlas names are added here then.

Enforced by the UI atlas text budget check (`tools/ui_atlas/textbudget.py`, README "Text budget check"): at 390 px
light a card may show 10 lines / 40 words, a list row 3 / 14, a Feed Item (`[data-testid=feed-item]`) 8 / 23, a Home
workout row (`[data-testid=workout-row] [data-card]`) 3 / 9. Every visible word counts, also `aria-hidden` ones;
accessible-only (sr-only) text does not. Exempt: cards in sheets, dialogs and menus, the `Dev - ` states, "How to"
and "Comments" cards. A state with a card over it fails; `--no-text-budget` skips the check.

## 14. One question per screen

Every analytics screen answers one question, top to bottom:

1. **Verdict**: one line in plain words, the screen's h1 ("Rising · around February", "On track this week").
2. **Evidence**: one chart or one short list with one time window, named once.
3. **Action**: at most one, and it agrees with the verdict (a rising lift never gets "Change goal" as its button).
4. **Details**: one tap deeper (a sheet row, "All weeks", the lift's own page), never on the same screen.

Real sets ("195 lb × 8") come before estimates (Est. 1RM). Calm words only: no red, no "bad", no warnings.
Verdict wording lives in one pure util per scope (or in the backend service), never inline in JSX.

The four scopes and their homes:

- **Lift**: the exercise page (`/exercises/:id`).
- **Area**: the area page (`/areas/:group`).
- **Session**: the workout view and the finish summary.
- **Everything**: Progress (`/analytics`).

Examples in the atlas: "Progress - consistency stat sheet", "Progress - all weeks" (details one tap deeper),
"Progress - strength goal stat sheet".
