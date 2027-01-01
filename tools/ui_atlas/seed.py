"""Seed a rich, deterministic UI-atlas world through the API only.

python tools/ui_atlas/seed.py --url http://127.0.0.1:8071

Idempotent: users are created when missing; if `atlas` already has workouts the world is left as it is
(run it on a fresh database to rebuild). Dates are relative to today (America/New_York).

World: atlas (main user, ~8 weeks of strength, bodyweight and cardio workouts, body weight entries,
a Strength Goal, a Habit Goal, a custom exercise with a note, a template), friends Noah and Maya
(workouts, reactions, comments; crew of three with a challenge), friend Kim (pending crew invitation
from atlas), Sam (pending friend request to atlas). The in-progress workout (draft) is client-side
(localStorage), so atlas.py puts it in the browser.
"""
import argparse
import datetime as dt
import sys
import uuid
from zoneinfo import ZoneInfo

import requests

PASSWORD = "demo-Pass-123"
MAIN = "atlas"
FRIENDS = ("Noah", "Maya", "Kim")
REQUESTER = "Sam"
TODAY = dt.datetime.now(ZoneInfo("America/New_York")).date()


class Api:
    def __init__(self, base, user):
        self.base = base.rstrip("/") + "/api/"
        requests.post(self.base + "register/", json={"username": user, "password": PASSWORD,
                                                     "email": f"{user.lower()}@example.com", "gender": "male"})
        r = requests.post(self.base + "login/", json={"username": user, "password": PASSWORD})
        r.raise_for_status()
        self.h = {"Authorization": "Bearer " + r.json()["access"]}
        self.user = user

    def __call__(self, method, path, json=None, ok=(200, 201, 204), **params):
        r = requests.request(method, self.base + path, json=json, headers=self.h, params=params or None)
        if r.status_code not in ok:
            print(f"  ! {self.user} {method} {path}: {r.status_code} {r.text[:160]}")
        try:
            return r.json()
        except ValueError:
            return None


def exercises(api):
    ex = api("get", "exercises/")
    ex = ex.get("results", ex) if isinstance(ex, dict) else ex
    by = {e["name"]: e for e in ex}

    def pick(*names):
        return next(by[n] for n in names if n in by)

    return {
        "bench": pick("Barbell Bench Press - Medium Grip"),
        "row": pick("Bent Over Barbell Row"),
        "squat": pick("Barbell Squat"),
        "lat": pick("Wide-Grip Lat Pulldown"),
        "pull": next(e for e in ex if e.get("body_weight_share") and "ull" in e["name"]),
        "run": next(e for e in ex if e["category"] == "cardio"),
        # Exercise detail: all-time best a year old + recent lower sets / last session over 90 days ago
        "stale": pick("Dumbbell Bench Press"),
        "old": pick("Dumbbell Flyes"),
        # Exercise detail "top of range": used by no other state; one session, inside the year-old "stale" workout
        "top": pick("Dumbbell Shoulder Press", "Dumbbell Bicep Curl"),
    }


def workout(api, days_ago, rows):
    d = TODAY - dt.timedelta(days=days_ago)
    pes = []
    for i, (e, sets, *grp) in enumerate(rows):
        if isinstance(sets, dict):
            pes.append({"exercise_id": e["id"], "sets": 0, "reps_per_set": [], "weights_per_set": [], **sets})
        else:
            pes.append({"exercise_id": e["id"], "sets": len(sets), "reps_per_set": [r for _, r in sets],
                        "weights_per_set": [w for w, _ in sets], "weight_unit": "lb",
                        "superset_group": grp[0] if grp else None})
    groups = list(dict.fromkeys(e["muscle_group"].title() for e, sets, *_ in rows if not isinstance(sets, dict)))
    name = " and ".join(groups) + " Workout" if groups else "Cardio Workout"
    return api("post", "workouts/", {"name": name, "workout_day": d.isoformat(), "date": f"{d}T16:00:00Z", "performed_exercises": pes})


# "stale best": Est. 1RM 180 lb a year ago (6 x 150), an 11-month gap, then four recent sessions up to 177.3 lb (8 x 140),
# riding on the weekly bench workouts so no training day is added
STALE_RECENT = {3: [(135, 8)] * 3, 2: [(140, 7)] * 3, 1: [(140, 8), (140, 8), (140, 7)], 0: [(140, 8), (140, 8), (140, 7)]}


def seed_exercise_detail(a, ex):
    workout(a, 368, [(ex["stale"], [(145, 6)] * 3)])
    # "top of range" (Next time card: more weight, back to 6): its only session, top set 12 x 50 lb, rides on this
    # year-old workout: no workout added, nothing inside any recent window, and a first session is never a PR
    workout(a, 361, [(ex["stale"], [(150, 6), (150, 5), (145, 6)]), (ex["top"], [(50, 12), (50, 11), (45, 12)])])
    workout(a, 130, [(ex["old"], [(35, 10)] * 3)])  # "no recent set": nothing in the last 90 days
    workout(a, 123, [(ex["old"], [(40, 8), (40, 8), (35, 10)])])


def seed_main(a, ex, custom):
    seed_exercise_detail(a, ex)
    for week in range(9):  # body weight, weekly, before the workouts so bodyweight rows get a snapshot
        a("post", "body-weight/", {"date": (TODAY - dt.timedelta(days=7 * week + 1)).isoformat(),
                                   "weight": str(182 - week * 0.6), "weight_unit": "lb"})
    for week in range(8, -1, -1):  # 8 weeks back to this week, 3 sessions a week
        base = 8 - week  # progression
        d0 = 7 * week + 5
        workout(a, d0, [(ex["bench"], [(155 + 5 * base, 8)] * 3), (ex["row"], [(135 + 5 * base, 8)] * 3),
                        *([(ex["stale"], STALE_RECENT[week])] if week in STALE_RECENT else [])])
        if d0 - 2 >= 0:
            workout(a, d0 - 2, [(ex["squat"], [(185 + 10 * base, 5)] * 4),
                                (ex["run"], {"duration_sec": 1200 + 60 * base, "distance": f"{3 + base * 0.1:.2f}",
                                             "distance_unit": "km"})])
        if d0 - 4 >= 0:
            workout(a, d0 - 4, [(ex["pull"], [(0, 6 + base // 2), (0, 6 + base // 3)], 1),
                                (ex["lat"], [(120 + 5 * base, 10)] * 3, 1), (custom, [(65 + 5 * base, 10)] * 3)])
    best = a("get", "strength-goals/best/", exercise_id=ex["bench"]["id"], today=TODAY.isoformat())
    a("post", "strength-goals/", {"exercise_id": ex["bench"]["id"], "weight": 225, "weight_unit": "lb", "reps": 5,
                                  "deadline": (TODAY + dt.timedelta(days=60)).isoformat(), "today": TODAY.isoformat()})
    a("put", "habit-goal/", {"days_per_week": 3}, today=TODAY.isoformat())
    a("post", "templates/", {"name": "Push Day", "exercises": [
        {"exercise_id": ex["bench"]["id"], "order": 0, "target_sets": 3},
        {"exercise_id": custom["id"], "order": 1, "target_sets": 3}]})
    seed_reached_goal(a, ex)
    return best


def seed_reached_goal(a, ex):
    """A Strength Goal reached today (Goals reached page and its remove confirm); idempotent."""
    if listify(a("get", "strength-goals/reached/")):
        return
    a("post", "strength-goals/", {"exercise_id": ex["row"]["id"], "weight": 180, "weight_unit": "lb", "reps": 8,
                                  "deadline": (TODAY + dt.timedelta(days=60)).isoformat(), "today": TODAY.isoformat()})
    workout(a, 0, [(ex["row"], [(185, 8)] * 3)])


def listify(x):
    return x.get("results", x) if isinstance(x, dict) else x


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8071")
    base = ap.parse_args().url
    a = Api(base, MAIN)
    ex = exercises(a)
    if a("get", "workouts/", summary=1):
        seed_reached_goal(a, ex)  # added later: an older seeded world gets it too
        print("atlas already seeded; only a missing reached goal added (use a fresh database to rebuild)")
        return
    custom = a("post", "exercises/", {"name": "Landmine Press", "muscle_group": "shoulders",
                                      "category": "strength", "equipment": "barbell"})
    a("patch", f"exercises/{custom['id']}/", {"note": "Stand square, brace, press up and slightly forward."})
    seed_main(a, ex, custom)

    fr = {u: Api(base, u) for u in FRIENDS}
    for u, f in fr.items():
        a("post", "friend-requests/", {"username": u}, ok=(200, 201))
        for r in f("get", "friends/")["incoming"]:
            f("post", f"friend-requests/{r['id']}/accept/")
    for k, (u, f) in zip((1.0, 0.8), (("Noah", fr["Noah"]), ("Maya", fr["Maya"]))):
        q = lambda x: round(x * k / 5) * 5
        workout(f, 12, [(ex["bench"], [(q(225), 5)] * 3), (ex["lat"], [(q(180), 8)] * 3)])
        workout(f, 6, [(ex["squat"], [(q(275), 5)] * 4)])
        workout(f, 3, [(ex["bench"], [(q(245), 5)] * 3), (ex["row"], [(q(185), 8)] * 3)])
        workout(f, 1, [(ex["run"], {"duration_sec": 1800, "distance": "5.00", "distance_unit": "km"})])
        workout(f, 0, [(ex["pull"], [(0, 10), (0, 8)])])
    Api(base, REQUESTER)("post", "friend-requests/", {"username": MAIN}, ok=(200, 201))

    # reactions and comments, both ways
    mine = [i for i in a("get", "feed/")["results"] if i["is_own"]][:3]
    theirs = [i for i in a("get", "feed/")["results"] if not i["is_own"]][:3]
    for i, item in enumerate(mine):
        fr["Noah"]("put", f"feed/workouts/{item['workout_id']}/kudos/", {"kind": ("strong", "fire", "kudos")[i]})
        fr["Maya"]("put", f"feed/workouts/{item['workout_id']}/kudos/", {"kind": "kudos"})
    if mine:
        w = mine[0]["workout_id"]
        first = fr["Noah"]("post", f"feed/workouts/{w}/comments/", {"text": "Solid session, those rows are moving.", "client_id": str(uuid.uuid5(uuid.NAMESPACE_URL, "seed-1"))})
        a("post", f"feed/workouts/{w}/comments/", {"text": "Thanks! Felt strong today.", "reply_to": first["id"], "client_id": str(uuid.uuid5(uuid.NAMESPACE_URL, "seed-2"))})
        a("put", f"feed/workouts/{w}/comments/{first['id']}/like/")
        fr["Maya"]("post", f"feed/workouts/{w}/comments/", {"text": "Pull-ups next week together?", "client_id": str(uuid.uuid5(uuid.NAMESPACE_URL, "seed-3"))})
    for item in theirs:
        a("put", f"feed/workouts/{item['workout_id']}/kudos/", {"kind": "fire"})
    if theirs:
        a("post", f"feed/workouts/{theirs[0]['workout_id']}/comments/", {"text": "Nice one!", "client_id": str(uuid.uuid5(uuid.NAMESPACE_URL, "seed-4"))})

    # crew of three with a challenge, plus a pending crew invitation to Kim
    t = TODAY.isoformat()
    a("post", "crew/", {"name": "Iron Crew"}, today=t)
    friends = {f["username"]: f["id"] for f in a("get", "friends/")["friends"]}
    for u in ("Noah", "Maya", "Kim"):
        a("put", f"crew/invited/{friends[u]}/", today=t)
    for u in ("Noah", "Maya"):
        for inv in fr[u]("get", "crew/", today=t)["invitations"]:
            fr[u]("post", f"crew/invitations/{inv['crew']['id']}/accept/", today=t)
    crew = a("post", "crew/challenges/", {"kind": "sets", "amount": 60, "muscle_group": "back"}, today=t)
    ch = ((crew or {}).get("crew") or {}).get("challenge")
    if ch:
        fr["Noah"]("post", f"crew/challenges/{ch['id']}/me/", today=t)
    print("seeded:", MAIN, "friends", sorted(friends), "request from", REQUESTER, "challenge", bool(ch))


if __name__ == "__main__":
    sys.exit(main())
