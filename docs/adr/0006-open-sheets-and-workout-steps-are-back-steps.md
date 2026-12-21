# Open sheets and workout steps are back steps

Status: superseded by [0009](0009-screens-are-back-steps-overlays-are-not.md).

The app runs from the iPhone Home Screen, where swiping from the edge is the main way back and iOS ties it to the browser history. Sheets, dialogs, menus and the steps inside a workout were plain component state, so a swipe skipped them and left the page. Each of them now adds a history entry when it opens and removes it when it closes, through one shared mechanism.

## Considered options

- **Block the edge swipe and draw our own**: iOS doesn't let a web app turn it off reliably, so both would play.
- **Keep them as state**: simpler, but back leaves the page with a sheet open and loses an open exercise.

## Consequences

- New sheets and workout steps must use the shared mechanism, never their own history calls.
- Closing a sheet any other way must remove its entry, or back appears to do nothing.
- Navigating from inside a sheet replaces its entry.
