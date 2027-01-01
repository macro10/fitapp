"""The UI atlas registry: every screen state worth seeing, how to reach it, and in which themes.

A state: name, route (the App.jsx pattern it covers), path (format string over the ids atlas.py
resolves from the seeded world), steps (done after the page loads), and options:
console_ok: regex of console errors the state is meant to cause (not listed as errors).
themes, user (None = logged out), draft (put an in-progress workout in the browser), nav_state (the navigation
state the app would pass when it opens the page itself), mock
(API answers to fake, for error and empty states: a status code, or a dict of dotted JSON fields to replace in the real answer).

expect: "role:name regex" (no role = heading) that must be visible after the steps, else the state FAILS;
a leading "!" = must not be there; a list = all of them;
every sheet, dialog and menu state has one (test_coverage.py checks the titles).

Steps: ("click", "label regex") clicks the first button / menu item / link / tab / text matching it;
("wait", ms); ("fill", "label regex", "text"); ("press", "Escape"); ("search", "text") types into the search box.
"""

BOTH = ("light", "dark")


def next_monday():
    import datetime as dt
    today = dt.date.today()
    return (today + dt.timedelta(days=7 - today.weekday())).isoformat()


def strength_lift(eid, name, status, then, now, change=0.0, share=None):
    """One lift of an Area page answer's `strength`. then/now = (weight, reps, days ago)."""
    from datetime import date, timedelta

    def day(ago):
        return (date.today() - timedelta(days=ago)).isoformat()

    def one(weight, reps, ago):
        return {"weight": weight, "reps": reps, "weight_unit": "lb", "uses_body_weight": share is not None,
                "body_weight_used": 170 if share else None, "body_weight_used_unit": "lb" if share else None, "workout_day": day(ago)}
    a, b = one(*then), one(*now)
    by_reps = share is not None and then[0] == now[0]

    def height(s):
        return s["reps"] if by_reps else s["weight"] + (170 * share / 100 if share else 0)
    period = {"then": a, "now": b, "change": change, "sessions": 4, "scale": "reps" if by_reps else "load" if share else "weight",
              "points": [{"day": day(then[2]), "set": 0, "value": height(a), "record": False},
                         {"day": day(now[2]), "set": 1, "value": height(b), "record": change > 0}]}
    counted = status == "counted"
    slot = next(i for i, top in enumerate((3, 6, 9, 12, 999)) if now[1] <= top)
    return {"exercise_id": eid, "name": name, "body_weight_share": share, "status": status, "sessions": 4 if counted else 2,
            "last_day": day(now[2]), "best_set": b, "sets": [a, b] if counted else [],
            "best_by_reps": [{"reps": r, "set": b if i == slot else None, "record": i == slot and change > 0}
                             for i, r in enumerate(("1-3", "4-6", "7-9", "10-12", "13+"))],
            "periods": {"3m": period, "6m": period, "1y": period} if counted else None}


def strength_patch(*lifts):
    main = lifts[0]["exercise_id"] if lifts else None
    return {"strength": {"main_lift": {"3m": main, "6m": main, "1y": main}, "lifts": list(lifts)}}


def crew_reached():
    """Mocks for a Crew that reached its target today: the moment in the Feed, and the same numbers on the Crew's week."""
    import datetime as dt
    today = dt.date.today()
    moment = {"starts_on": (today - dt.timedelta(days=today.weekday())).isoformat(), "day": today.isoformat(),
              "crew_name": "Iron Crew", "trained_days": 12, "target": 12}
    return [(FEED_API, {"crew_moments": [moment]}), (CREW_API, {"crew.week.trained_days": 12, "crew.week.target": 12})]


FEED_API, CREW_API, FRIENDS_API = "**/api/feed/?*", "**/api/crew/?*", "**/api/friends/"
NO_CREW = {"crew": None, "invitations": [], "suggest_start": True}
NO_FRIENDS = {"friends": [], "incoming": [], "outgoing": []}
NO_MOMENTS = {"crew_moments": [], "challenge_moments": []}  # without a Crew there are none
LIGHT = ("light",)

SET_GOALS = {"focus": 14, "normal": 10, "maintain": 6, "off": None}


def weekly_patch(level, sets):
    """An Area page answer's `weekly_sets`: sets = the 12 windows of 7 days, oldest first, the last one ending today."""
    import datetime as dt
    today, goal = dt.date.today(), SET_GOALS[level]
    ends = [today - dt.timedelta(days=7 * (len(sets) - 1 - i)) for i in range(len(sets))]
    return {"weekly_sets": {"level": level, "goal": goal, "met": None if goal is None else sum(n >= goal for n in sets),
                            "weeks": [{"starts_on": (end - dt.timedelta(days=6)).isoformat(), "ends_on": end.isoformat(), "sets": n}
                                      for end, n in zip(ends, sets)]}}


def balance_patch(next_area, *groups):
    """The Areas card's answer (/api/analytics/muscle-balance/): groups = (name, sets, days since, level), what to
    train first on top."""
    return {"groups": [{"muscle_group": name, "state": "usual", "recent_sets": sets, "usual_sets": 8, "last_trained": None,
                        "days_since": days, "level": level, "goal": SET_GOALS[level], "suggested": level == "normal"}
                       for name, sets, days, level in groups],
            "order": [name for name, *_ in groups], "next_area": next_area}


BALANCE = "**/api/analytics/muscle-balance/**"
AREAS_MIXED = balance_patch("legs", ("legs", 0, 8, "normal"), ("back", 6.5, 5, "normal"), ("shoulders", 8, 2, "normal"),
                            ("chest", 14, 2, "focus"), ("arms", 9, 1, "normal"), ("core", 3, None, "off"))
AREAS_MET = balance_patch(None, ("back", 12, 5, "normal"), ("legs", 10, 4, "normal"), ("chest", 14, 3, "focus"),
                          ("shoulders", 11, 2, "normal"), ("arms", 10, 1, "normal"), ("core", 6, 0, "maintain"))
DRAFT_ID = "atlas-draft"
# once-only hints already seen by the atlas user (utils/seenOnce.js: "<name>:<username>")
SEEN_SUMMARY_HINT = {"firstSummaryHint:atlas": "1"}
PICK_BENCH = [("search", "bench press"), ("wait", 600), ("click", "bench press - medium")]
EXERCISE = [("click", "add exercise"), ("wait", 800)] + PICK_BENCH
MORE = [("click", "^more$"), ("wait", 400)]
SUPERSET = EXERCISE + MORE + [("click", "start a superset"), ("wait", 800), ("search", "bent over barbell"), ("wait", 600),
                              ("click", "bent over barbell row"), ("wait", 600)]

GLANCE = "**/api/workouts/*/glance/**"
FEED_API = "**/api/feed/?*"


def reacted(name, kind, uid, friend=True):
    return {"user": {"id": uid, "username": name}, "kind": kind, "is_friend": friend}


def feed_record(lift, kind="heaviest", value=185.0, gain=10.0, unit="lb", reps=5, **more):
    """A Feed item's `headline`. value None = a friend's bodyweight estimate, whose numbers the server withholds."""
    logged = {"weight": value, "weight_unit": "lb", "reps": reps, "uses_body_weight": False} if kind == "heaviest" else None
    return {"exercise_id": 1, "exercise_name": lift, "is_custom": False, "kind": kind, "value": value, "unit": unit, "gain": gain,
            "set": logged, "more_records": 0, "more_lifts": 0, **more}


def feed_item(n, who, name, headline=None, main=("back",), by=(), comment=None, comments=1, **more):
    """One item of the Feed's answer, done yesterday; by = those who reacted, comment = (who, text)."""
    import datetime as dt
    day = (dt.date.today() - dt.timedelta(days=1)).isoformat()
    kinds = [r["kind"] for r in by]
    pr = headline and {k: headline[k] for k in ("exercise_id", "exercise_name", "is_custom", "kind", "value", "unit")}
    shown = headline and headline["value"] is not None
    return {"workout_id": 900000 + n, "user": {"id": 900 + n, "username": who}, "date": day + "T12:00:00-05:00", "workout_day": day,
            "saved_at": day + "T13:00:00-05:00", "name": name, "exercise_count": 1, "total_sets": 3, "total_volume": 4440,
            "cardio_duration_sec": 0, "prs": [{**pr, "performed_exercise_id": 1 if shown else None, "set_index": 0 if shown else None}] if pr else [],
            "headline": headline, "muscles": {"main": list(main), "secondary": []}, "kudos_count": len(by), "kudoed_by_me": False,
            "reactions": {k: kinds.count(k) for k in ("kudos", "strong", "fire")}, "my_reaction": None, "reacted_by": list(by)[:3],
            "comment_count": comments if comment else 0, "is_own": False,
            "latest_comment": comment and {"user": {"id": 990, "username": comment[0]}, "text": comment[1], "created_at": day + "T14:00:00-05:00"}, **more}


def feed_mock(*items):
    return [(FEED_API, {"results": list(items), "next": None, "crew_moments": [], "challenge_moments": []})]


CARDIO = {"total_sets": 0, "total_volume": 0, "cardio_duration_sec": 1800, "main": ()}
LONG_NAME, LONG_LIFT = "Maximiliana_Featherstonehaugh_1987", "Single Arm Overhead Kettlebell Squat with Alternating Renegade Row"
FEED_LONG = feed_mock(
    feed_item(1, LONG_NAME, "Saturday Morning Shoulders, Chest, Arms and Everything Else I Could Fit In",
              feed_record(LONG_LIFT, is_custom=True, value=1002.5, gain=12.5, reps=12, more_lifts=11), main=("shoulders", "legs"),
              by=[reacted(LONG_NAME + "_jr", "strong", 951), reacted("Bartholomew.Montgomery-Cholmondeley", "fire", 952)], comments=128,
              comment=(LONG_NAME + "_jr", "I have never seen anyone hold that position for so long, let alone with that much weight overhead. "
                       "Next week you have to show me how you set up for it, because mine falls over every single time!")),
    feed_item(2, LONG_NAME, "Saturday Morning Shoulders, Chest, Arms and Everything Else I Could Fit In"))
# a friend's record nobody reacted to, and five people who reacted (the workout page's answer lists everyone, the viewer too)
FEED_PICK = feed_mock(feed_item(1, "Maya", "Back Workout", feed_record("Bent Over Barbell Row")), feed_item(2, "Noah", "Legs Workout", main=("legs",)))
REACTED = [reacted("Priya", "kudos", 951, False), reacted("Jonas", "strong", 952, False), reacted("Kim", "fire", 953),
           reacted("Noah", "strong", 954), reacted("atlas", "fire", 2, False)]
WHO_REACTED = {"kudos_count": 5, "kudoed_by_me": True, "my_reaction": "fire", "reactions": {"kudos": 1, "strong": 2, "fire": 2}}
FEED_WHO = [(FEED_API, {**{f"results.0.{k}": v for k, v in WHO_REACTED.items()}, "results.0.reacted_by": [REACTED[3], REACTED[2], REACTED[1]]}),
            ("**/api/feed/workouts/*/", {**WHO_REACTED, "reacted_by": REACTED})]


def comment_row(n, who, text, parent=None, to=None, likes=0, liked=False, **more):
    """One comment as the server sends it, `n` days old; parent = id of the comment it is under, to = (id, name) it answers."""
    from datetime import datetime, timedelta, timezone
    at = datetime.now(timezone.utc) - timedelta(days=n)
    return {"id": 99000 - n, "user": {"id": {"Noah": 981, "Maya": 982}[who], "username": who}, "text": text, "created_at": at.isoformat(),
            "can_delete": False, "is_friend": True, "parent_id": parent, "reply_to": to and {"id": to[0], "username": to[1]},
            "like_count": likes, "liked_by_me": liked, **more}


COMMENTS_API = "**/api/feed/workouts/*/comments/"
THREAD = [comment_row(6, "Noah", "Those squats looked easy. What is next?", likes=2, liked=True, can_delete=True),
          comment_row(5, "Maya", "Two more weeks, then a new max.", parent=98994, to=(981, "Noah"), likes=1),
          comment_row(4, "Noah", "I want to see that!", parent=98994, to=(982, "Maya")),
          comment_row(3, "Maya", "Same time on Friday?")]


STORIES_API, ACTIVITY_API = "**/api/feed/stories/", "**/api/social/activity/"


def story_mock(item=None):
    """Mocks for the row of stories: the viewer without one, and Priya (in no Feed post, so her name finds her story) with `item`."""
    import datetime as dt
    old = (dt.date.today() - dt.timedelta(days=9)).isoformat()
    priya = item["user"] if item else {"id": 901, "username": "Priya"}
    return [(STORIES_API, {"people": [
        {"user": {"id": 2, "username": "atlas"}, "is_self": True, "latest_id": None, "latest_day": old, "items": []},
        {"user": priya, "is_self": False, "latest_id": item and item["workout_id"], "latest_day": item["workout_day"] if item else old,
         "items": [item] if item else []}]})]


OPEN_STORY = [("click", "priya"), ("wait", 600)]


def activity_mock(full=True):
    """Mocks for the Activity sheet. Seen is faked too: a state must not clear the seeded news for the next one."""
    from datetime import datetime, timedelta, timezone
    now = datetime.now(timezone.utc)

    def at(hours):
        return (now - timedelta(hours=hours)).isoformat()
    people = [{"id": 980 + i, "username": n} for i, n in enumerate(("Priya", "Noah", "Maya"))]
    work = {"id": 900001, "name": "Back Workout", "workout_day": (now - timedelta(days=2)).date().isoformat()}
    items = [{"kind": "reaction", "workout": work, "people": [{"user": u, "kind": k} for u, k in zip(people, ("fire", "strong", "kudos"))],
              "count": 4, "created_at": at(1), "new": True},
             {"kind": "comment", "workout": work, "user": people[1], "text": "Solid session, those rows are moving.", "comment_id": 99001,
              "created_at": at(3), "new": True},
             {"kind": "reply", "workout": work, "user": people[2], "text": "Same time on Friday?", "comment_id": 99002,
              "created_at": at(50), "new": False, "on_own": False}]
    return [(ACTIVITY_API, {"requests": [{"id": 99003, "created_at": at(2), "from": {"id": 985, "username": "Sam"}}] if full else [],
                            "invitations": [], "items": items if full else [], "unseen": 5 if full else 0}),
            ("**/api/social/seen/", 204)]


def S(name, route, path=None, steps=(), themes=LIGHT, **opts):
    return {"name": name, "route": route, "path": path or route, "steps": list(steps), "themes": themes, **opts}


SCREENS = [
    # Home
    S("Home", "/", themes=BOTH),
    S("Home - profile sheet", "/", steps=[("click", "open profile")], themes=BOTH, expect="dialog:^profile$"),
    S("Home - profile sheet, nav trace on", "/", storage={"navTrace": "1"}, steps=[("click", "open profile")], themes=BOTH,
      expect="dialog:^profile$"),
    S("Home - workout actions menu", "/", steps=[("click", "^more actions for")], expect="menu:^more actions for"),
    S("Home - delete workout confirm", "/", steps=[("click", "^more actions for"), ("click", "delete workout")],
      expect="alertdialog:^delete “"),
    S("Home - with draft", "/", draft=True),
    S("Home - draft actions menu", "/", draft=True, steps=[("click", "^more actions for")], expect="menu:^more actions for"),
    S("Home - delete draft confirm", "/", draft=True,
      steps=[("click", "^more actions for"), ("click", "delete draft")], expect="alertdialog:^delete in-progress"),
    S("Home - start workout (template picker)", "/", steps=[("click", "start workout"), ("click", "^templates$")],
      expect="tabpanel:templates"),
    S("Template picker - template actions menu", "/", steps=[("click", "start workout"), ("click", "^templates$"),
                                                             ("click", "^more actions for")], expect="menu:^more actions for"),
    S("Template picker - delete template confirm", "/", steps=[("click", "start workout"), ("click", "^templates$"),
      ("click", "^more actions for"), ("click", "delete")], expect="alertdialog:^delete template"),
    S("Home - week stat sheet", "/", steps=[("click", "^this week")], themes=BOTH, expect="dialog:^this week"),
    S("Home - API error", "/", mock=[("**/api/workouts/**", 500)]),
    # Progress
    S("Progress", "/analytics", themes=BOTH),
    S("Progress - habit goal dialog", "/analytics", steps=[("click", "^edit weekly goal")], expect="dialog:how many days"),
    S("Progress - consistency stat sheet", "/analytics", steps=[("click", r"^averaging \d|days a week for \d")], themes=BOTH, expect="dialog:^consistency"),
    S("Progress - consistency chart held", "/analytics", steps=[("click", r"^averaging \d|days a week for \d"), ("hold", "[data-part=plot]", 0.3)], themes=BOTH, expect="dialog:^consistency"),
    S("Progress - all weeks", "/analytics", steps=[("click", r"^averaging \d|days a week for \d"), ("click", "^all weeks")], expect="dialog:^consistency"),
    S("Progress - strength goal stat sheet", "/analytics", steps=[("click", "bench")], themes=BOTH, expect="dialog:bench.*goal$"),
    S("Progress - strength goal chart held", "/analytics", steps=[("click", "bench"), ("hold", "[data-part=plot]", 0.4)], themes=BOTH, expect="dialog:bench.*goal$"),
    # The Areas card ("Last 7 days")
    S("Progress - areas next", "/analytics", themes=BOTH, mock=[(BALANCE, AREAS_MIXED)], like="Progress"),
    S("Progress - areas goal met", "/analytics", steps=[("click", "^chest, ")], mock=[(BALANCE, AREAS_MIXED)], like="Progress"),
    S("Progress - areas off", "/analytics", steps=[("click", "^core, ")], mock=[(BALANCE, AREAS_MIXED)], like="Progress"),
    S("Progress - areas all met", "/analytics", mock=[(BALANCE, AREAS_MET)], like="Progress"),
    S("Progress - set goal sheet", "/analytics", steps=[("click", "^set goal")], themes=BOTH, mock=[(BALANCE, AREAS_MIXED)],
      expect="dialog:^set goal for legs", like="Progress"),
    S("Progress - set goal save failed", "/analytics", steps=[("click", "^set goal"), ("click", "^focus"), ("wait", 600)],
      mock=[(BALANCE, AREAS_MIXED), ("**/api/set-goals/**", 500)], like="Progress"),
    S("Progress - API error", "/analytics", mock=[("**/api/analytics/**", 500)]),
    # Area page: the seeded answer, or with the state under test patched in
    S("Area - chart held", "/areas/:group", "/areas/chest", steps=[("hold", "[data-part=plot]", 0.5)], themes=BOTH),
    S("Area - new lift", "/areas/:group", "/areas/chest", mock=[("**/api/analytics/areas/**", strength_patch(
        strength_lift(1, "Cable Pectoral Flys", "new", (19.5, 15, 9), (19.5, 15, 9))))]),
    S("Area - one lift", "/areas/:group", "/areas/chest", mock=[("**/api/analytics/areas/**", strength_patch(
        strength_lift(1, "Bench Press", "counted", (175, 3, 84), (187.5, 3, 2), 0.0714)))]),
    S("Area - older open", "/areas/:group", "/areas/chest", steps=[("click", "^older")], mock=[("**/api/analytics/areas/**", strength_patch(
        strength_lift(1, "Bench Press", "counted", (175, 3, 84), (187.5, 3, 2), 0.0714),
        strength_lift(2, "Decline Press", "older", (155, 5, 90), (155, 5, 90)),
        strength_lift(3, "Machine Chest Press", "older", (120, 10, 200), (120, 10, 200))))]),
    S("Area - a drop", "/areas/:group", "/areas/chest", themes=BOTH, mock=[("**/api/analytics/areas/**", strength_patch(
        strength_lift(1, "Bench Press", "counted", (200, 3, 80), (190, 3, 2), -0.05)))]),
    S("Area - bodyweight", "/areas/:group", "/areas/chest", mock=[("**/api/analytics/areas/**", strength_patch(
        strength_lift(1, "Dips", "counted", (10, 8, 80), (25, 8, 2), 0.083, share=100),
        strength_lift(2, "Pushups", "counted", (0, 12, 80), (0, 20, 5), 0.2, share=70)))]),
    S("Area", "/areas/:group", "/areas/chest", themes=BOTH),
    S("Area - goal met most weeks", "/areas/:group", "/areas/chest", themes=BOTH,
      mock=[("**/api/analytics/areas/**", weekly_patch("normal", [10, 12, 6, 11, 10.5, 13, 8, 10, 12, 14, 4.5, 11]))]),
    S("Area - goal off", "/areas/:group", "/areas/chest",
      mock=[("**/api/analytics/areas/**", weekly_patch("off", [4, 6, 0, 5, 3.5, 6, 2, 0, 4, 7, 5, 3]))]),
    S("Area - weekly sets held", "/areas/:group", "/areas/chest", themes=BOTH,
      # scrolled first: the bottom bar would lie over the plot and take the finger
      steps=[("scroll", "section[aria-labelledby=area-weekly-sets-title]"), ("hold", "[data-testid=weekly-sets-plot]", 0.5)]),
    S("Area - not trained", "/areas/:group", "/areas/core",
      mock=[("**/api/analytics/areas/**", {**strength_patch(), **weekly_patch("normal", [0] * 12)})]),
    S("Area - api error", "/areas/:group", "/areas/chest", mock=[("**/api/analytics/areas/**", 500)]),
    # Friends
    S("Feed", "/friends", themes=BOTH),
    S("Feed - API error", "/friends", mock=[("**/api/feed/**", 500)]),
    S("Feed - no friends", "/friends", themes=BOTH, expect="link:^add by username$",
      mock=[(FEED_API, {"results": [], "next": None, "has_friends": False, **NO_MOMENTS}), (CREW_API, NO_CREW), (FRIENDS_API, NO_FRIENDS)]),
    S("Feed - crew target reached", "/friends", themes=BOTH, mock=crew_reached(), expect="link:reached its target"),
    S("Feed - start a crew", "/friends", themes=BOTH, mock=[(FEED_API, NO_MOMENTS), (CREW_API, NO_CREW)],
      expect="link:crew"),
    S("Feed - crew invitation", "/friends", themes=BOTH, expect="link:morning lifters",
      mock=[(FEED_API, NO_MOMENTS), (CREW_API, {**NO_CREW, "invitations": [
          {"crew": {"id": 999999, "name": "Morning Lifters"}, "from": {"id": 999999, "username": "sam"}}]})]),
    S("Manage friends", "/friends/manage", themes=BOTH),
    S("Manage friends - no friends", "/friends/manage", mock=[(FRIENDS_API, NO_FRIENDS), (CREW_API, NO_CREW)],
      expect=["heading:invite", "!button:^(unfriend|retry)"]),
    S("Manage friends - about invite links sheet", "/friends/manage", steps=[("click", "^about invite links")],
      themes=BOTH, expect="dialog:^about invite links"),
    # the confirm opens on top of the about sheet, which stays open behind it
    S("Manage friends - reset invite link confirm", "/friends/manage",
      steps=[("click", "^about invite links"), ("click", "^reset link$")], expect="alertdialog:reset your invite link"),
    S("Manage friends - unfriend confirm", "/friends/manage", steps=[("click", "unfriend")], expect="alertdialog:^unfriend"),
    S("Crew", "/friends/crew", themes=BOTH),
    S("Crew - no crew", "/friends/crew", mock=[(CREW_API, NO_CREW)], expect="button:^start crew$"),
    S("Crew - leave challenge", "/friends/crew", steps=[("click", "leave challenge")], expect="alertdialog:^leave the challenge"),
    S("Crew - propose challenge", "/friends/crew", mock=[("**/api/crew/?*", {"crew.challenge": None, "crew.can_propose_for": next_monday()})],
      steps=[("click", "propose a challenge")], expect="dialog:propose a challenge"),
    S("Crew - leave crew confirm", "/friends/crew", steps=[("click", "leave crew")], expect="alertdialog:^leave"),
    S("Friend profile", "/friends/people/:id", "/friends/people/{friend}", themes=BOTH),
    S("Friend profile - menu", "/friends/people/:id", "/friends/people/{friend}", steps=[("click", "workout actions|more|actions")],
      expect="menuitem:^unfriend"),
    S("Friend profile - unfriend confirm", "/friends/people/:id", "/friends/people/{friend}",
      steps=[("click", "more|actions"), ("click", "unfriend")], expect="alertdialog:^unfriend"),
    S("Friend workout", "/friends/workouts/:id", "/friends/workouts/{friend_workout}", themes=BOTH),
    S("Own workout in feed (comments)", "/friends/workouts/:id", "/friends/workouts/{workout}"),
    S("Friend workout - delete comment confirm", "/friends/workouts/:id", "/friends/workouts/{friend_workout}",
      steps=[("click", "delete comment|comment actions|delete")], expect="alertdialog:delete this comment"),
    S("Friend workout - not available", "/friends/workouts/:id", "/friends/workouts/999999",
      console_ok=r"status of 404"),
    # Auth and invites
    S("Sign in", "/auth", user=None, themes=BOTH),
    # The top-level error boundary (health signals): the dev crash hook throws while rendering once, Reload recovers.
    S("Something went wrong", "/", storage={"devGallery": "1", "devCrash": "1"}, themes=BOTH,
      expect="^something went wrong$", console_ok=r"dev crash",
      back_na="error screen: Reload is the only way on"),
    S("Invite - logged out", "/invite/:token", "/invite/{invite}", user=None),
    S("Invite - invalid link", "/invite/:token", "/invite/not-a-real-token"),
    # Logger
    S("Log (redirect)", "/log"),
    S("Weekly volume (redirect)", "/analytics/volume"),
    S("Logger - draft", "/log/:draftId", f"/log/{DRAFT_ID}", draft=True, themes=BOTH),
    S("Logger - menu", "/log/:draftId", f"/log/{DRAFT_ID}", draft=True, steps=[("click", "workout actions|more|actions")],
      expect="menu:workout actions"),
    S("Logger - delete workout confirm", "/log/:draftId", f"/log/{DRAFT_ID}", draft=True,
      steps=[("click", "workout actions|more|actions"), ("click", "delete workout|discard|cancel workout")],
      expect="alertdialog:delete workout|discard"),
    S("Exercise selector", "/workout/exercise-selector", themes=BOTH),
    S("Exercise selector - custom exercise sheet", "/workout/exercise-selector",
      steps=[("click", "^custom exercise$")], expect="dialog:add custom exercise"),
    S("Exercise selector - edit custom exercise sheet", "/workout/exercise-selector",
      steps=[("search", "landmine"), ("wait", 600), ("click", "^edit landmine press")], expect="dialog:edit custom exercise"),
    S("Logger - add exercise", "/log/:draftId/add", f"/log/{DRAFT_ID}", draft=True,
      steps=[("click", "add exercise"), ("wait", 800)]),
    S("Logger - exercise screen", "/log/:draftId/exercise/:itemKey", f"/log/{DRAFT_ID}", draft=True,
      steps=EXERCISE),
    # a user without saved workouts (list mocked empty) who has not logged a set here: the empty state says how
    S("Logger - exercise screen (first time)", "/log/:draftId/exercise/:itemKey", f"/log/{DRAFT_ID}", draft=True,
      mock=[("**/api/workouts/?summary=1**", [])], steps=EXERCISE),
    # Live PR: the draft's done bench (8 x 135) beats records mocked lower; history mocked empty
    # (the seeded bench sessions are heavier, so the real app rightly shows no mark here)
    S("Logger - live PR", "/log/:draftId", f"/log/{DRAFT_ID}", draft=True, themes=BOTH,
      mock=[("**/api/exercises/*/records/**", {"best_e1rm": {"value": 100}, "prs": [{"kind": "heaviest", "value": 100, "unit": "lb"}]}),
            ("**/api/exercises/*/history/**", [])],
      expect="img:^personal record$"),
    S("Logger - how to sheet", "/log/:draftId/exercise/:itemKey", f"/log/{DRAFT_ID}", draft=True,
      steps=EXERCISE + [("click", "^how to$")], expect="dialog:^how to$"),
    S("Logger - exercise history sheet", "/log/:draftId/exercise/:itemKey", f"/log/{DRAFT_ID}", draft=True,
      steps=EXERCISE + [("click", "^last time")], expect="dialog:history"),
    # More: the controls used now and then (step, typed weight + other unit, superset), one button under the wheels
    S("Logger - more sheet", "/log/:draftId/exercise/:itemKey", f"/log/{DRAFT_ID}", draft=True, themes=BOTH,
      steps=EXERCISE + MORE, expect="dialog:^more$"),
    S("Logger - more sheet (bodyweight)", "/log/:draftId/exercise/:itemKey", f"/log/{DRAFT_ID}", draft=True,
      steps=[("click", "add exercise"), ("wait", 800), ("search", "pullups"), ("wait", 600), ("click", "pullups")] + MORE,
      expect="dialog:^more$"),
    # in a superset: the screen keeps a marker (not tappable), switching / finishing / adding members is in More
    S("Logger - exercise screen (superset)", "/log/:draftId/exercise/:itemKey", f"/log/{DRAFT_ID}", draft=True,
      steps=SUPERSET),
    S("Logger - more sheet (superset)", "/log/:draftId/exercise/:itemKey", f"/log/{DRAFT_ID}", draft=True,
      steps=SUPERSET + MORE, expect="dialog:^more$"),
    # Workouts and exercises
    S("Workout", "/workouts/:id", "/workouts/{workout}", themes=BOTH),
    # Session Glance (summary card): {workout} = one area; a seeded two-area session; the first of its kind is patched in
    S("Workout view - two areas", "/workouts/:id", "/workouts/{two_area_workout}", themes=BOTH),
    S("Workout view - first of its kind", "/workouts/:id", "/workouts/{two_area_workout}",
      mock=[(GLANCE, {"volume": {"total": 9960, "previous_total": None, "change_pct": None,
                                 "series": [{"workout_id": 0, "workout_day": "2026-01-01", "total_volume": 9960}]}})],
      expect="img:the first of its kind"),
    S("Workout view - glance error", "/workouts/:id", "/workouts/{two_area_workout}", mock=[(GLANCE, 500)]),
    S("Workout - more actions", "/workouts/:id", "/workouts/{workout}", steps=[("click", "more actions")], expect="menuitem:^rename"),
    S("Workout - rename sheet", "/workouts/:id", "/workouts/{workout}",
      steps=[("click", "more actions"), ("click", "rename")], expect="dialog:rename workout"),
    S("Workout - delete confirm", "/workouts/:id", "/workouts/{workout}",
      steps=[("click", "more actions"), ("click", "delete")], expect="alertdialog:^delete “"),
    S("Workout summary", "/workouts/:id/summary", "/workouts/{workout}/summary", themes=BOTH, storage=SEEN_SUMMARY_HINT),
    # right after finishing: the duration comes in the navigation state and takes the day's place in the meta line
    S("Workout summary (just finished)", "/workouts/:id/summary", "/workouts/{workout}/summary", themes=BOTH,
      storage=SEEN_SUMMARY_HINT, nav_state={"durationMs": 47 * 60 * 1000}),
    # the once-only sentence not shown yet (it shows when the workout has nothing to compare with)
    S("Workout summary (first time)", "/workouts/:id/summary", "/workouts/{workout}/summary"),
    S("Workout summary - save template sheet", "/workouts/:id/summary", "/workouts/{workout}/summary",
      steps=[("click", "save as template")], expect="dialog:save as template"),
    S("Exercise detail - strength", "/exercises/:id", "/exercises/{bench}", themes=BOTH),
    S("Exercise detail - chart held", "/exercises/:id", "/exercises/{bench}", steps=[("hold", "[data-part=plot]", 0.5)], themes=BOTH),
    S("Exercise detail - chart all", "/exercises/:id", "/exercises/{stale}", steps=[("click", "^all$")], themes=BOTH),
    S("Exercise detail - custom with note", "/exercises/:id", "/exercises/{custom}"),
    S("Exercise detail - bodyweight", "/exercises/:id", "/exercises/{pull}"),
    S("Exercise detail - cardio", "/exercises/:id", "/exercises/{run}"),
    S("Exercise detail - never done", "/exercises/:id", "/exercises/{never}"),
    S("Exercise detail - stale best", "/exercises/:id", "/exercises/{stale}", themes=BOTH),
    S("Exercise detail - no recent set", "/exercises/:id", "/exercises/{old}"),
    S("Exercise detail - top of range", "/exercises/:id", "/exercises/{top}", themes=BOTH),
    S("Exercise detail - 1RM sheet", "/exercises/:id", "/exercises/{stale}", steps=[("click", "^est. 1rm and percentages")],
      themes=BOTH, expect="dialog:^est. 1rm"),
    S("Exercise detail - 1RM sheet (every 5%)", "/exercises/:id", "/exercises/{stale}",
      steps=[("click", "^est. 1rm and percentages"), ("click", "^show every 5%")], themes=BOTH, expect="dialog:^est. 1rm"),
    S("Exercise detail - 1RM sheet (info)", "/exercises/:id", "/exercises/{stale}",
      steps=[("click", "^est. 1rm and percentages"), ("click", "^what this number means")], expect="dialog:^est. 1rm"),
    # from the More card's row (the Est. 1RM sheet's last row opens the same sheet)
    S("Exercise detail - PR history sheet", "/exercises/:id", "/exercises/{bench}",
      steps=[("click", "^pr history")], expect="dialog:^pr history"),
    S("Exercise detail - API error", "/exercises/:id", "/exercises/{bench}", mock=[("**/api/exercises/*/records/**", 500)]),
    S("Exercise detail - how to sheet", "/exercises/:id", "/exercises/{bench}", steps=[("click", "^how to do it")],
      expect="dialog:^how to"),
    S("Body weight", "/body-weight", themes=BOTH),
    S("Body weight - chart held", "/body-weight", steps=[("hold", "[data-part=plot]", 0.5)], themes=BOTH),
    # Goals and recap
    S("New goal", "/goals/new", themes=BOTH),
    # /goals/new opens the lift picker first; the sheet opens from the comparison card of the form
    S("New goal - how reached sheet", "/goals/new", steps=PICK_BENCH + [("wait", 800), ("click", "your best|how a goal is reached")],
      themes=BOTH, expect="dialog:how a goal is reached"),
    S("Goals reached", "/goals/reached"),
    S("Goals reached - remove goal confirm", "/goals/reached", steps=[("click", "^remove ")],
      expect="alertdialog:remove this goal"),
    S("Goal", "/goals/:id", "/goals/{goal}", themes=BOTH),
    S("Goal - remove goal confirm", "/goals/:id", "/goals/{goal}", steps=[("click", "^remove goal$")],
      expect="alertdialog:remove this goal"),
    S("Recap", "/recap", themes=BOTH),
    S("Recap - last week", "/recap/:monday", "/recap/{monday}"),
    # API errors (ui-07): every page that loads data shows what failed + Retry
    S("Manage friends - API error", "/friends/manage", mock=[("**/api/friends/**", 500)], expect="button:^retry$"),
    S("Crew - API error", "/friends/crew", mock=[("**/api/crew/**", 500)], expect="button:^retry$"),
    S("Friend profile - API error", "/friends/people/:id", "/friends/people/{friend}", mock=[("**/api/friends/**", 500)],
      expect="couldn.t load this page"),
    # The Feed's posts (friends/FeedPost.jsx); a post's link is named by all it says
    S("Feed - own post", "/friends", steps=[("scroll", "li[data-testid=feed-item]:has([data-testid=record-panel]):not(:has(button[aria-pressed]))")],
      expect=r"link:^you .*workout.*bent over barbell row, .*185 lb.*10 lb more than before"),
    S("Feed - cardio", "/friends", mock=feed_mock(
        feed_item(1, "Maya", "Cardio Workout", feed_record("Running, Treadmill", "distance", 8.05, 1.61, "km"), **CARDIO),
        feed_item(2, "Noah", "Cardio Workout", comment=("Maya", "Nice and easy."), **CARDIO), feed_item(3, "Kim", "Cardio Workout", **CARDIO)),
      expect=r"link:^maya cardio workout.*running, treadmill, .*\d (mi|km).*30 min"),
    S("Feed - long texts", "/friends", themes=BOTH, mock=FEED_LONG, expect="link:^maximiliana_.*everything else.*alternating renegade row, .*11 more lifts"),
    S("Feed - hidden record", "/friends", mock=feed_mock(
        feed_item(1, "Maya", "Back Workout", feed_record("Pullups", "e1rm", None, None), total_volume=0)),
      expect=r"link:^maya back workout.*pullups, strongest yet(?!, )"),
    S("Feed - reaction picker", "/friends", themes=BOTH, mock=FEED_PICK, expect="dialog:^choose a reaction$",
      steps=[("hold", "li:has([data-testid=record-panel]) button[aria-label^='React to']", 0.5), ("wait", 900)]),
    # the click on the one who reacted first proves that the sheet lists everyone, not just the post's three
    S("Feed - who reacted", "/friends", mock=FEED_WHO, steps=[("click", "^reactions: you, "), ("wait", 600), ("click", "^priya$")],
      expect="dialog:^reactions$"),
    S("Feed - comments sheet", "/friends", themes=BOTH, mock=[(COMMENTS_API, {"comments": THREAD})],
      steps=[("click", "^comment on maya"), ("wait", 600)], expect=["dialog:^comments$", "button:^reply to noah$"]),
    S("Feed - comments empty", "/friends", mock=[(COMMENTS_API, {"comments": []})],
      steps=[("click", "^comment on noah"), ("wait", 600)], expect=["dialog:^comments$", "!button:^reply to"]),
    S("Feed - replying", "/friends", mock=[(COMMENTS_API, {"comments": THREAD})],
      steps=[("click", "^comment on maya"), ("wait", 600), ("click", "^reply to noah")], expect=["dialog:^comments$", "button:^cancel"]),
    S("Feed - delete comment with replies", "/friends", mock=[(COMMENTS_API, {"comments": THREAD})],
      steps=[("click", "^comment on your"), ("wait", 600), ("click", "^delete comment by noah")], expect="alertdialog:^delete this comment"),
    # The stories above the Feed (friends/StoriesRow.jsx, StoryViewer.jsx)
    S("Feed - story record", "/friends", themes=BOTH, steps=OPEN_STORY, expect="dialog:.",
      mock=story_mock(feed_item(1, "Priya", "Back Workout", feed_record("Bent Over Barbell Row")))),
    S("Feed - story muscles", "/friends", steps=OPEN_STORY, expect="dialog:.",
      mock=story_mock(feed_item(1, "Priya", "Legs Workout", main=("legs",)))),
    S("Feed - story cardio", "/friends", steps=OPEN_STORY, expect="dialog:.",
      mock=story_mock(feed_item(1, "Priya", "Cardio Workout", **CARDIO))),
    S("Feed - story comments", "/friends", steps=[*OPEN_STORY, ("click", "say something nice"), ("wait", 600)],
      expect=["dialog:^comments$", "button:^reply to noah$"],
      mock=[*story_mock(feed_item(1, "Priya", "Back Workout", feed_record("Bent Over Barbell Row"))), (COMMENTS_API, {"comments": THREAD})]),
    S("Feed - nobody trained", "/friends", mock=story_mock(), expect="^friends$"),
    # The bell (friends/ActivitySheet.jsx)
    S("Feed - activity", "/friends", themes=BOTH, mock=activity_mock(), steps=[("click", "^activity"), ("wait", 600)],
      expect=["dialog:^activity$", "button:^accept"]),
    S("Feed - activity empty", "/friends", mock=activity_mock(full=False), steps=[("click", "^activity"), ("wait", 600)],
      expect=["dialog:^activity$", "!button:^(accept|retry)"]),
    S("Feed - activity error", "/friends", mock=[(ACTIVITY_API, 500)], steps=[("click", "^activity"), ("wait", 600)],
      expect=["dialog:^activity$", "button:^retry$"]),
    S("Friend workout - API error", "/friends/workouts/:id", "/friends/workouts/{friend_workout}",
      mock=[("**/api/feed/workouts/**", 500)], expect="couldn.t load this workout"),
    S("Exercise selector - API error", "/workout/exercise-selector", mock=[("**/api/exercises/**", 500)],
      expect="couldn.t load exercises"),
    S("Workout - API error", "/workouts/:id", "/workouts/{workout}", mock=[("**/api/workouts/**", 500)],
      expect="couldn.t load this workout"),
    S("Workout summary - API error", "/workouts/:id/summary", "/workouts/{workout}/summary",
      mock=[("**/api/workouts/**", 500)], expect="couldn.t load the summary"),
    S("Body weight - API error", "/body-weight", mock=[("**/api/body-weight/**", 500)], expect="button:^retry$"),
    S("Goals reached - API error", "/goals/reached", mock=[("**/api/strength-goals/**", 500)], expect="button:^retry$"),
    S("Goal - API error", "/goals/:id", "/goals/{goal}", mock=[("**/api/strength-goals/**", 500)], expect="button:^retry$"),
    S("Recap - API error", "/recap/:monday", "/recap/{monday}", mock=[("**/api/recaps/**", 500)], expect="button:^retry$"),
    S("Recaps - API error", "/recap", mock=[("**/api/recaps/**", 500)], expect="button:^retry$"),
    S("Dev - components stat tiles", "/dev/components", "/dev/components#stat-tiles", steps=[("scroll", "#stat-tiles")],
      themes=BOTH, storage={"devGallery": "1"}, expect="^stat tiles$"),
    S("Dev - components trend chart", "/dev/components", "/dev/components#trend-chart", steps=[("scroll", "#trend-chart")],
      themes=BOTH, storage={"devGallery": "1"}, expect="^trend chart$"),
    S("Dev - components week days", "/dev/components", "/dev/components#week-days", steps=[("scroll", "#week-days")],
      themes=BOTH, storage={"devGallery": "1"}, expect="^week days$"),
    S("Dev - components pr row", "/dev/components", "/dev/components#pr-row", steps=[("scroll", "#pr-row")],
      themes=BOTH, storage={"devGallery": "1"}, expect="^pr row$"),
    S("Dev - components choice group", "/dev/components", "/dev/components#choice-group", steps=[("scroll", "#choice-group")],
      themes=BOTH, storage={"devGallery": "1"}, expect="^choice group$"),
    S("Dev - components session history", "/dev/components", "/dev/components#session-history", steps=[("scroll", "#session-history")],
      themes=BOTH, storage={"devGallery": "1"}, expect="^session history$"),
    S("Dev - components cards", "/dev/components", "/dev/components#cards", steps=[("scroll", "#cards")],
      themes=BOTH, storage={"devGallery": "1"}, expect="^cards$"),
    S("Dev - components short names", "/dev/components", "/dev/components#short-names", steps=[("scroll", "#short-names")],
      themes=BOTH, storage={"devGallery": "1"}, expect="^short names$"),
]


# Back checks (back.py): per state, flows that arrive by tapping from the parent, scroll, open a child and go back.
# xfail = a known failure (reports/back-audit.md) and the ticket that fixes it.
HOME, PROGRESS, FEED = ("goto", "/"), ("tap", "css:nav a[href='/analytics']"), ("tap", "css:nav a[href='/friends']")
CARD = ("tap", "^(back|legs|chest|arm)")
FEED_ITEM = ("tap", "css:a[data-tap='link'][href^='/friends/workouts/']")  # the Feed Item link (named by who + short title + ...)
# a friend's record panel in its middle: the post's link must lie over it
FEED_PANEL = ("tap", "point:css:li:has(button[aria-pressed]) [data-testid=record-panel]")
EXERCISE_LINK = ("tap", "css:main a[href^='/exercises/']")
LOG_BENCH = [("tap", "^start workout$"), ("fill", "bench press"), ("tap", "^bench press"), ("tap", "^log set"),
             ("tap", "^done$")]


APP_SCREEN = r"^/(?!auth|invite/)"  # any screen behind login (backnot: back after logout must not land on one)
SUMMARY_OR_LOG = r"^/workouts/\d+/summary|^/log"


def F(name, steps, via=(), xfail=None, xfail_bottom=None):
    return {"name": name, "steps": list(steps), "via": tuple(via), "xfail": xfail, "xfail_bottom": xfail_bottom}


BACK = {
    # Area page (goal-scopes 03): opened from Progress, back returns there where it was
    "Area": [
        F("Area: opened from Progress -> back", [HOME, PROGRESS, ("scroll", 600), ("tap", "css:section[aria-labelledby=areas-title] li:nth-child(2) button"),
                                                 ("mark", "p"), ("tap", "css:section[aria-labelledby=areas-title] a[href^='/areas/']"),
                                                 ("at", "^/areas/"), ("back", "p")], via=["/", "/analytics"]),
    ],
    "Home": [F("Home: card -> workout -> back", [HOME, ("scroll", 900), ("mark", "home"), CARD, ("scroll", 300),
                                                 ("back", "home")], via=["/workouts/:id"]),
             F("Home: profile -> log out -> back leaves the app", [
                 HOME, ("tap", "^open profile$"), ("tap", "^log out$"), ("at", "^/auth"),
                 ("backnot", APP_SCREEN)], via=["/auth"])],
    "Progress": [
        F("Progress: muscle group -> area -> back", [HOME, PROGRESS, ("scroll", 600), ("mark", "p"),
                                                     ("tap", "css:section[aria-labelledby=areas-title] a[href^='/areas/']"),
                                                     ("at", "^/areas/"), ("back", "p")],
          via=["/", "/areas/:group"]),
        F("Progress: best lifts show more -> exercise -> back", [HOME, PROGRESS, ("tap?", "^show more$"),
                                                                 ("scroll", 1200), ("mark", "p"),
                                                                 ("tap", "css:section[aria-labelledby=best-lifts-title] li:last-child a[href^='/exercises/']"),
                                                                 ("back", "p")], via=["/", "/exercises/:id"]),
    ],
    # Exercise detail: its own header Back must return to the opener where it was; its session rows
    # open workouts (exercise-page 03) and back must return to the same place.
    "Exercise detail - strength": [
        F("Exercise detail: header back -> workout", [
            HOME, CARD, ("scroll", 300), ("mark", "w"), EXERCISE_LINK, ("scroll", 400), ("tapback", "^back$", "w")],
          via=["/", "/workouts/:id"]),
        F("Exercise detail: session -> workout -> back", [
            HOME, CARD, EXERCISE_LINK, ("scroll", 500), ("mark", "e"),
            ("tap", "css:[data-testid=session-row] a[href^='/workouts/']"), ("scroll", 200), ("back", "e")],
          via=["/", "/workouts/:id"]),
        # a sheet is not a back step: back from the workout lands on the exercise page (its sheet shown again, as the
        # sheet states check), and closing the sheet leaves the page we marked
        F("Exercise detail: PR history row -> workout -> back", [
            HOME, CARD, EXERCISE_LINK, ("scroll", 600), ("mark", "e"), ("tap", "^pr history"),
            ("tap", "css:[role=dialog] a[href^='/workouts/']"), ("backnot", "^/workouts/"), ("tap", "^close$"), ("same", "e")],
          via=["/", "/workouts/:id"]),
    ],
    "Feed": [
        F("Feed: item -> friend workout -> back", [HOME, FEED, ("scroll", 800), ("mark", "f"),
                                                   FEED_PANEL, ("at", "^/friends/workouts/"),
                                                   ("scroll", 400), ("back", "f")],
          via=["/", "/friends/workouts/:id"]),
        F("Feed: comments sheet closed -> friend workout -> back", [HOME, FEED, ("mark", "f"), ("tap", "^comment on"), ("tap", "^close$"),
          ("same", "f"), FEED_ITEM, ("back", "f")], via=["/", "/friends/workouts/:id"]),
        # no scroll before the mark: the run at the bottom waits for a new address, and a story keeps the address
        F("Feed: story -> back", [HOME, FEED, ("mark", "f"), ("tap", "css:[data-story-of]"), ("back", "f")], via=["/"]),
        # the sheet is no back step: back from the workout shows it again, closing it leaves the page we marked
        F("Feed: activity row -> workout -> back", [
            HOME, FEED, ("mark", "f"), ("tap", "^activity"), ("tap", "css:[role=dialog] a[href*='/workouts/']"),
            ("at", "^/(friends/)?workouts/"), ("backnot", "^/(friends/)?workouts/"), ("tap", "^close$"), ("same", "f")],
          via=["/", "/friends/workouts/:id"]),
    ],
    "Friend profile": [F("Friend profile: workout -> back", [
        HOME, FEED, ("tap", "^maya$"), ("scroll", 300), ("mark", "fp"),
        FEED_ITEM, ("back", "fp")],
        via=["/", "/friends", "/friends/workouts/:id"])],
    "Workout": [F("Workout: exercise -> back", [HOME, CARD, ("scroll", 300), ("mark", "w"), EXERCISE_LINK,
                                                ("back", "w")], via=["/", "/exercises/:id"])],
    "Recap": [F("Recap: week -> back", [HOME, PROGRESS, ("tap", "^earlier weeks"), ("mark", "r"),
                                        ("tap", "css:main a[href^='/recap/']"), ("back", "r")],
                via=["/", "/analytics", "/recap/:monday"]),
              F("Recaps: show all -> week -> back", [HOME, PROGRESS, ("tap", "^earlier weeks"), ("tap", "^show all"),
                                                    ("scroll", 1400), ("mark", "ra"),
                                                    ("tap", "css:main li:last-child a[href^='/recap/']"), ("back", "ra")],
                via=["/", "/analytics", "/recap/:monday"])],
    # Starting a template replaces the selector: back from the workout goes to the tab it started from
    "Exercise selector": [F("Exercise selector: Templates tab -> Start -> workout -> back -> Home", [
        HOME, ("tap", "^start workout$"), ("tap", "^templates$"),
        ("tap", "css:main [role=tabpanel] [aria-label^='Start ']"), ("at", r"^/log/[^/]+$"),
        ("backnot", r"^/log/|^/workout/exercise-selector"), ("at", "^/$")],
        via=["/", "/workout/exercise-selector", "/log/:draftId"])],
    "Logger - exercise screen": [F("Logger: exercise -> back -> workout, selector -> back, workout -> back -> Home", [
        HOME, ("mark", "home"), *LOG_BENCH, ("scroll", 300), ("mark", "workout"), ("tap", "^bench press(?!.*actions)"), ("back", "workout"),
        ("tap", "add exercise"), ("back", "workout"), ("back", "home")],
        via=["/", "/workout/exercise-selector", "/log/:draftId/exercise/:itemKey", "/log/:draftId", "/log/:draftId/add"])],
    "Workout summary": [F("Workout summary Done -> Home", [
        HOME, ("mark", "home"), *LOG_BENCH, ("tap", "^finish"), ("tap?", "^(finish|yes|save workout)"), ("tap", "^done$"),
        ("same", "home"), ("backnot", SUMMARY_OR_LOG)],
        via=["/", "/workout/exercise-selector", "/log/:draftId/exercise/:itemKey", "/log/:draftId", "/workouts/:id/summary"])],
}
BACK.update({
    "Logger - add exercise": [F("Logger: workout -> Add exercise -> back -> workout", [
        HOME, *LOG_BENCH, ("scroll", 300), ("mark", "w"), ("tap", "add exercise"), ("at", r"^/log/[^/]+/add$"),
        ("back", "w")],
        via=["/", "/workout/exercise-selector", "/log/:draftId/exercise/:itemKey", "/log/:draftId", "/log/:draftId/add"])],
    "Goals reached": [F("Goals reached: workout -> back", [
        HOME, PROGRESS, ("tap", "^reached strength goals$"), ("mark", "g"), ("tap", "css:main a[href^='/workouts/']"),
        ("back", "g")], via=["/", "/analytics", "/workouts/:id"])],
    "Manage friends": [F("Manage friends: friend -> profile -> back", [
        HOME, FEED, ("tap", "^manage friends$"), ("mark", "m"), ("tap", "css:main a[href^='/friends/people/']"),
        ("back", "m")], via=["/", "/friends", "/friends/people/:id"])],
})
# Session Glance (session-glance 04): the two-area session is reached from its Home card, as a user would
TWO_AREA_CARD = ("tap", "^chest and back")
AREA_RING = ("tap", "css:[data-testid='session-glance'] a[href^='/areas/']")
BACK["Workout view - two areas"] = [
    F("Workout view: area ring -> Area -> back (history, then header Back)", [
        HOME, TWO_AREA_CARD, ("scroll", 200), ("mark", "w"), AREA_RING, ("at", "^/areas/"), ("back", "w"),
        AREA_RING, ("at", "^/areas/"), ("tapback", "^back$", "w")], via=["/", "/areas/:group"]),
    F("Workout view: lift row -> exercise -> back", [
        HOME, TWO_AREA_CARD, ("scroll", 500), ("mark", "w"), EXERCISE_LINK, ("at", "^/exercises/"), ("back", "w")],
      via=["/", "/exercises/:id"]),
]
GLANCE_MOCKED = ("same page as 'Workout view - two areas' with a mocked glance answer (flows arrive by taps and carry "
                 "no mocks); its rings and lift rows are covered by the 'Workout view: ...' flows")
DETAIL_LEAF = "same page as 'Exercise detail - strength', whose flows cover header Back, session row and PR history row"
BACK_NA = {  # page states without a flow, and why (overlays get the close check; API errors and dev have a default)
    "Progress - areas next": "same page as 'Progress' with a mocked answer",
    "Progress - areas goal met": "same page as 'Progress' with a mocked answer",
    "Progress - areas off": "same page as 'Progress' with a mocked answer",
    "Progress - areas all met": "same page as 'Progress' with a mocked answer",
    "Progress - set goal sheet": "same page as 'Progress' with a mocked answer",
    "Progress - set goal save failed": "same page as 'Progress' with a mocked answer",
    "Area - goal met most weeks": "same page as 'Area' with a mocked answer",
    "Area - goal off": "same page as 'Area' with a mocked answer",
    "Area - weekly sets held": "same page as 'Area', the chart held",
    "Area - not trained": "same page as 'Area' with a mocked answer",
    "Area - chart held": "same page as 'Area', the chart held",
    "Area - new lift": "same page as 'Area' with a mocked answer",
    "Area - one lift": "same page as 'Area' with a mocked answer",
    "Area - older open": "same page as 'Area' with a mocked answer",
    "Area - a drop": "same page as 'Area' with a mocked answer",
    "Area - bodyweight": "same page as 'Area' with a mocked answer",
    "Area - api error": "error state: no child screen",
    "Home - with draft": "covered by 'Home: card -> workout -> back'",
    "Home - start workout (template picker)": "a page (the selector), covered by 'Exercise selector: Templates tab'",
    "Feed - no friends": "same page as 'Feed' with a mocked answer",
    "Feed - crew target reached": "same page as 'Feed' with a mocked answer",
    "Feed - start a crew": "same page as 'Feed' with a mocked answer",
    "Feed - crew invitation": "same page as 'Feed' with a mocked answer",
    "Manage friends - no friends": "same page as 'Manage friends' with a mocked answer",
    "Crew": "leaf: no child screen",
    "Crew - no crew": "covered by Crew (same page, other mock)",
    "Crew - propose challenge": "covered by Crew (same page, other mock)",
    "Friend workout": "leaf: social mode has no exercise links",
    "Own workout in feed (comments)": "covered by 'Workout: exercise -> back' (same exercise list)",
    "Friend workout - not available": "leaf: message only",
    "Sign in": "logged out: no child screen",
    "Invite - logged out": "logged out: message only",
    "Invite - invalid link": "leaf: message only",
    "Log (redirect)": "redirect: no screen of its own",
    "Weekly volume (redirect)": "redirect: no screen of its own",
    "Logger - draft": "covered by 'Logger: exercise -> back -> workout ...'",
    "Logger - live PR": "covered by 'Logger: exercise -> back -> workout ...'",
    "Logger - exercise screen (superset)": "covered by 'Logger: exercise -> back -> workout ...' (same page, in a superset)",
    "Logger - exercise screen (first time)": "covered by 'Logger: exercise -> back -> workout ...' (same page, hint shown)",
    "Workout view - first of its kind": GLANCE_MOCKED,
    **{f"Feed - {name}": "same page as 'Feed', whose flows open a post and its comments" for name in (
        "story record", "story muscles", "story cardio", "story comments", "nobody trained", "activity", "activity empty", "activity error",
        "comments sheet", "comments empty", "replying", "delete comment with replies",
        "own post", "cardio", "long texts", "hidden record", "reaction picker", "who reacted")},
    "Workout view - glance error": GLANCE_MOCKED + "; the lift list under the error is the same list",
    "Workout summary (just finished)": "covered by 'Workout summary Done -> Home' (same page, with the duration)",
    "Workout summary (first time)": "covered by 'Workout summary Done -> Home' (same page, hint shown)",
    "Exercise detail - chart held": "same page as 'Exercise detail - strength', a point held",
    "Body weight - chart held": "same page as 'Body weight', a point held",
    "Exercise detail - chart all": DETAIL_LEAF,
    "Exercise detail - custom with note": DETAIL_LEAF,
    "Exercise detail - bodyweight": DETAIL_LEAF,
    "Exercise detail - stale best": DETAIL_LEAF,
    "Exercise detail - no recent set": DETAIL_LEAF,
    "Exercise detail - top of range": DETAIL_LEAF,
    "Exercise detail - cardio": DETAIL_LEAF,
    "Exercise detail - never done": DETAIL_LEAF,
    "Exercise detail - how to sheet": DETAIL_LEAF,
    "Body weight": "leaf: no child screen",
    "New goal": "form: the lift picker returns by replace, not a back step",
    "Goal": "leaf: no child screen",
    "Recap - last week": "covered by 'Recap: week -> back'",
}
for _s in SCREENS:
    if _s["name"] in BACK:
        _s["back"] = BACK[_s["name"]]
    if _s["name"] in BACK_NA:
        _s["back_na"] = BACK_NA[_s["name"]]


def check_like(states):
    """`like` = the state whose known problems (bigtext_known.json, EXPECTED in jump.py) also apply to this one."""
    names = {s["name"] for s in states}
    for s in states:
        if s.get("like", s["name"]) not in names:
            raise ValueError(f"'{s['name']}' is like an unknown state: '{s['like']}'")


check_like(SCREENS)
