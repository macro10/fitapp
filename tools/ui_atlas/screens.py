"""The UI atlas registry: every screen state worth seeing, how to reach it, and in which themes.

A state: name, route (the App.jsx pattern it covers), path (format string over the ids atlas.py
resolves from the seeded world), steps (done after the page loads), and options:
themes, user (None = logged out), draft (put an in-progress workout in the browser), mock
(API answers to fake, for error and empty states: a status code, or a dict of dotted JSON fields to replace in the real answer).

Steps: ("click", "label regex") clicks the first button / menu item / link / tab / text matching it;
("wait", ms); ("fill", "label regex", "text"); ("press", "Escape"); ("search", "text") types into the search box.
"""

BOTH = ("light", "dark")


def next_monday():
    import datetime as dt
    today = dt.date.today()
    return (today + dt.timedelta(days=7 - today.weekday())).isoformat()
LIGHT = ("light",)
DRAFT_ID = "atlas-draft"


def S(name, route, path=None, steps=(), themes=LIGHT, **opts):
    return {"name": name, "route": route, "path": path or route, "steps": list(steps), "themes": themes, **opts}


SCREENS = [
    # Home
    S("Home", "/", themes=BOTH),
    S("Home - profile sheet", "/", steps=[("click", "open profile")], themes=BOTH),
    S("Home - workout actions menu", "/", steps=[("click", "^more actions for")]),
    S("Home - delete workout confirm", "/", steps=[("click", "^more actions for"), ("click", "delete workout")]),
    S("Home - with draft", "/", draft=True),
    S("Home - draft actions menu", "/", draft=True, steps=[("click", "^more actions for")]),
    S("Home - delete draft confirm", "/", draft=True,
      steps=[("click", "^more actions for"), ("click", "delete draft")]),
    S("Home - start workout (template picker)", "/", steps=[("click", "start workout|new workout|^\\+$")]),
    S("Home - API error", "/", mock=[("**/api/workouts/**", 500)]),
    # Progress
    S("Progress", "/analytics", themes=BOTH),
    S("Progress - muscle group sheet", "/analytics", steps=[("click", "muscle balance|muscle groups")]),
    S("Progress - habit goal dialog", "/analytics", steps=[("click", "weekly goal|days a week|habit")]),
    S("Progress - API error", "/analytics", mock=[("**/api/analytics/**", 500)]),
    S("Weekly volume", "/analytics/volume", themes=BOTH),
    # Friends
    S("Feed", "/friends", themes=BOTH),
    S("Feed - API error", "/friends", mock=[("**/api/feed/**", 500)]),
    S("Manage friends", "/friends/manage", themes=BOTH),
    S("Manage friends - reset invite link confirm", "/friends/manage", steps=[("click", "reset")]),
    S("Manage friends - unfriend confirm", "/friends/manage", steps=[("click", "unfriend")]),
    S("Crew", "/friends/crew", themes=BOTH),
    S("Crew - leave challenge", "/friends/crew", steps=[("click", "leave challenge")]),
    S("Crew - propose challenge", "/friends/crew", mock=[("**/api/crew/?*", {"crew.challenge": None, "crew.can_propose_for": next_monday()})],
      steps=[("click", "propose a challenge")]),
    S("Crew - leave crew confirm", "/friends/crew", steps=[("click", "leave crew")]),
    S("Friend profile", "/friends/people/:id", "/friends/people/{friend}", themes=BOTH),
    S("Friend profile - menu", "/friends/people/:id", "/friends/people/{friend}", steps=[("click", "workout actions|more|actions")]),
    S("Friend profile - unfriend confirm", "/friends/people/:id", "/friends/people/{friend}",
      steps=[("click", "more|actions"), ("click", "unfriend")]),
    S("Friend workout", "/friends/workouts/:id", "/friends/workouts/{friend_workout}", themes=BOTH),
    S("Own workout in feed (comments)", "/friends/workouts/:id", "/friends/workouts/{workout}"),
    S("Friend workout - delete comment confirm", "/friends/workouts/:id", "/friends/workouts/{friend_workout}",
      steps=[("click", "delete comment|comment actions|delete")]),
    S("Friend workout - not available", "/friends/workouts/:id", "/friends/workouts/999999"),
    # Auth and invites
    S("Sign in", "/auth", user=None, themes=BOTH),
    S("Invite - logged out", "/invite/:token", "/invite/{invite}", user=None),
    S("Invite - invalid link", "/invite/:token", "/invite/not-a-real-token"),
    # Logger
    S("Log (redirect)", "/log"),
    S("Logger - draft", "/log/:draftId", f"/log/{DRAFT_ID}", draft=True, themes=BOTH),
    S("Logger - menu", "/log/:draftId", f"/log/{DRAFT_ID}", draft=True, steps=[("click", "workout actions|more|actions")]),
    S("Logger - delete workout confirm", "/log/:draftId", f"/log/{DRAFT_ID}", draft=True,
      steps=[("click", "workout actions|more|actions"), ("click", "delete workout|discard|cancel workout")]),
    S("Exercise selector", "/workout/exercise-selector", themes=BOTH),
    S("Exercise selector - custom exercise sheet", "/workout/exercise-selector",
      steps=[("click", "custom|create exercise|new exercise")]),
    S("Logger - exercise screen", "/log/:draftId", f"/log/{DRAFT_ID}", draft=True,
      steps=[("click", "add exercise"), ("wait", 800), ("search", "bench press"), ("wait", 600), ("click", "bench press - medium")]),
    # Workouts and exercises
    S("Workout", "/workouts/:id", "/workouts/{workout}", themes=BOTH),
    S("Workout - more actions", "/workouts/:id", "/workouts/{workout}", steps=[("click", "more actions")]),
    S("Workout - rename sheet", "/workouts/:id", "/workouts/{workout}",
      steps=[("click", "more actions"), ("click", "rename")]),
    S("Workout - delete confirm", "/workouts/:id", "/workouts/{workout}",
      steps=[("click", "more actions"), ("click", "delete")]),
    S("Workout summary", "/workouts/:id/summary", "/workouts/{workout}/summary", themes=BOTH),
    S("Workout summary - save template sheet", "/workouts/:id/summary", "/workouts/{workout}/summary",
      steps=[("click", "save as template")]),
    S("Exercise detail - strength", "/exercises/:id", "/exercises/{bench}", themes=BOTH),
    S("Exercise detail - custom with note", "/exercises/:id", "/exercises/{custom}"),
    S("Exercise detail - bodyweight", "/exercises/:id", "/exercises/{pull}"),
    S("Exercise detail - cardio", "/exercises/:id", "/exercises/{run}"),
    S("Exercise detail - how to sheet", "/exercises/:id", "/exercises/{bench}", steps=[("click", "how to")]),
    S("Body weight", "/body-weight", themes=BOTH),
    # Goals and recap
    S("New goal", "/goals/new", themes=BOTH),
    S("Goals reached", "/goals/reached"),
    S("Goal", "/goals/:id", "/goals/{goal}", themes=BOTH),
    S("Recap", "/recap", themes=BOTH),
    S("Recap - last week", "/recap/:monday", "/recap/{monday}"),
]
