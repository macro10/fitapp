# 6. Push notifications

**Why:** A comment or an invitation waits until you happen to open the app.

**What:** Optional notifications on the phone, also with the app closed.

**Decisions**
- Off until turned on in the profile sheet. The app never asks by itself.
- Kinds, each with its own switch: comments on your workouts (on), friend requests and Crew invitations (on), reactions (off). Nothing about training, goals or missed days, ever.
- At most one per workout every ten minutes: "Ging and 2 others commented". Nothing between 10 pm and 8 am, local time; those show as the badge only.
- The text names the person and the workout, never the comment itself, because it shows on a locked screen.
- A tap opens the right page. Opening the app clears them.
- Logging out or turning it off ends them on that device.
- On iPhone it needs the app on the Home Screen; in a browser tab the switch says so.
- Needs two keys on the server. Without them the switch isn't shown.

**Not now:** e-mail, reminders, a summary of the day.
