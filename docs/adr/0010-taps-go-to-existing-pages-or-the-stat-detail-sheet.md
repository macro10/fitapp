# Taps go to existing pages or the stat detail sheet

Users expect many cards to be tappable, but a custom leaf page or modal for every card is complexity we don't want. So a tap only ever opens something that already exists: a page (workout, exercise detail, feed workout, crew) or the one shared stat detail sheet. A card with nothing to open is an Info Card and looks plainly not tappable. Three card kinds make this visible: Link Card / Link Row (chevron + press feedback, whole surface is one link), Info Card (no press, hover or chevron) and Action Card (an Info Card whose buttons are the only targets).

## Considered options

- **Everything tappable, one custom destination per card**: intuitive at first, but many small pages and modals to build and keep consistent.
- **Tappable only where a destination exists, with a distinct look** (chosen): fewer screens, and the look tells the user what a tap will do.
- **Keep ad-hoc onClick cards**: no extra components, but the same look behaves differently from screen to screen.

## Consequences

- `ui/link-card.jsx` (LinkCard, LinkRow, `pressClass`) is the only way to make a card tappable; `ui/card.jsx` InfoCard (Card is its alias) drops its shadow and is never tappable.
- Lint blocks `onClick` on Card/InfoCard and hand-made stretched links outside `components/ui`. Feed Item, Recap Card and Crew Week still use hand-made stretched links under a TEMP-02 override; ticket 02 migrates them and deletes it.
- Badges lose their hover colours: nothing that isn't tappable reacts to the pointer.
- Rule 12 in docs/ui-conventions.md; gallery section "Dev - components cards".
