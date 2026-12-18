# UI atlas

Screenshots of every page, sheet, dialog and menu of FitApp, plus a text index, so a Claude session can see the UI.

## Run
```bash
pip install -r tools/ui_atlas/requirements.txt && playwright install chromium
# app running on a fresh DB (e.g. fit-app start <slot> 8071), then once:
python tools/ui_atlas/seed.py --url http://127.0.0.1:8071      # user atlas + friends, API only
python tools/ui_atlas/atlas.py --url http://127.0.0.1:8071      # -> ui-atlas/ (git-ignored)
python tools/ui_atlas/atlas.py --only "feed,workout" --themes light --width 430
pytest tools/ui_atlas                                           # fails when App.jsx has a route screens.py lacks
```
Output: `ui-atlas/index.md`, `ui-atlas/sheets/NN.png` (6 states per sheet, labelled), `ui-atlas/shots/*.png` (full page).
A failing state is listed as FAILED in index.md; the run goes on.

## Adding a state
Add an entry to `screens.py` (name, route, path with `{ids}`, steps such as `("click", "more actions")`). New route in App.jsx → `test_coverage.py` fails until it is named.

## For a Claude session
1. Read `ui-atlas/index.md` first: path, how each state is reached, an accessibility outline, console errors, sideways scroll.
2. Then look at the contact sheets (`sheets/NN.png`) for the states you care about (index gives the sheet number).
3. Open a single `shots/*.png` only when you need the full page or detail.
