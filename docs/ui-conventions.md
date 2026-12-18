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
- Best example: "Recap" (Your weeks); "Exercise detail - how to section" key/value rows.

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
- Best example: "Home" card "2 PRs" chip; "Workout summary" PR section.
