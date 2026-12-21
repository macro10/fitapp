# Screens are back steps, overlays are not

Supersedes ADR 0006. That ADR turned every sheet, dialog, menu and picker into a history entry, so swiping back on iOS would close it. In use this felt wrong: a swipe that only closes a sheet doesn't match the rest of iOS, forward steps reopened things, and the mechanism needed timing workarounds that kept breaking. Now each screen is a URL and a back step. Overlays (ui/sheet, dialog, alert-dialog, popover, select) add no history entry. Back or a swipe with one open leaves the screen, and the overlay is closed on return.

## Considered options

- **Keep overlays as steps (0006)**: the swipe closes the sheet, but forward entries, races and masked locations stay.
- **Overlays as state, screens as URLs** (chosen): one navigation module owns history.

## Consequences

- A sheet that has a link inside it (Profile → Body weight) uses `useSheetState(name)`: it reopens when the user comes back through that link, but not after back or a swipe.
- Typed values survive an accidental back through `useFormMemory`.
- The logger's exercise screen was a step through `useLoggerStep` (TEMP-06) until ticket 06 made it a route (`/log/:draftId/exercise/:itemKey`).
