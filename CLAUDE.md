# CLAUDE.md - FitApp Project Guide

## Project Overview

FitApp is a full-stack fitness tracking application for logging workouts, tracking exercises, and viewing training analytics. Users can log exercises with sets, reps, and weights, then view progress through charts and statistics.

**Live at:** `localhost:3000` (frontend) and `localhost:8000` (backend API)

## Tech Stack

### Backend
- **Django 5.2** with Django REST Framework
- **PostgreSQL** (production) / SQLite (development)
- **JWT authentication** via `djangorestframework-simplejwt`
- Python 3.9+

### Frontend
- **React 18** with React Router v6
- **Tailwind CSS** for styling
- **Radix UI** primitives (via shadcn/ui pattern)
- **Recharts** for data visualization
- **Axios** for API calls with JWT interceptors

## Quick Commands

```bash
# Backend (from /backend directory)
source venv/bin/activate
python manage.py runserver          # Start dev server on :8000
python manage.py test               # Run tests
python manage.py makemigrations     # Create migrations
python manage.py migrate            # Apply migrations

# Frontend (from /frontend directory)
npm start                           # Start dev server on :3000
npm test                            # Run tests
npm run build                       # Production build
```

## Project Structure

```
fitapp/
├── backend/
│   ├── backend/
│   │   ├── settings/              # Split settings (development.py)
│   │   ├── urls.py                # Root URL config
│   │   └── views.py               # Auth views (login, register)
│   └── workouts/
│       ├── models.py              # Exercise, Workout, PerformedExercise
│       ├── views.py               # DRF ViewSets
│       ├── serializers.py         # DRF Serializers
│       ├── analytics.py           # Analytics calculation functions
│       ├── services/              # Business logic layer
│       ├── permissions/           # Custom DRF permissions
│       ├── exceptions/            # Custom exception handlers
│       └── api/analytics/         # Analytics API endpoints
│
├── frontend/src/
│   ├── components/
│   │   ├── analytics/             # Analytics dashboard
│   │   │   ├── cards/             # HabitGoalCard, NextStepCard, StrengthGoalsCard, etc.
│   │   │   ├── charts/            # ConsistencyChart, LiftTrendLine, BodyMap, WeeklyVolumeChart
│   │   │   └── tabs/              # OverallProgressTab
│   │   ├── workoutLogger/         # Workout creation flow
│   │   │   ├── ExerciseSelectorPage.jsx
│   │   │   ├── ExerciseScreen.jsx # Logged sets + reps/weight wheels + rest timer
│   │   │   └── WorkoutLoggerPage.jsx
│   │   └── ui/                    # Reusable components (shadcn/ui style)
│   ├── contexts/                  # AuthContext, WorkoutContext, ExerciseContext
│   ├── hooks/                     # useWorkoutLogger, useExerciseHistory, etc.
│   ├── api.js                     # API endpoint functions
│   └── apiClient.js               # Axios instance with JWT interceptors
```

## Data Models

### Exercise
- `name`, `muscle_group` (chest/back/shoulders/arms/legs/core)
- `category`: `cardio` → Exercise Kind Cardio, anything else → Strength (frontend `isCardio` in `utils/cardio.js`)
- `is_custom`, `owner` (for user-created exercises)
- `body_weight_share` (nullable int 10–100 step 10, ADR 0003; settable on create only, rejected on update; rejected for cardio): set → Bodyweight Exercise (frontend `isBodyweight` in `utils/setLoad.js`); catalog seeded by migrations 0018/0019; custom via the dialog's "Uses body weight" switch + share card (`CustomExerciseModal`, figure `ui/body-share-figure.jsx`, captions `utils/bodyShare.js`); detail page header shows the figure + "70% of body weight"
- Extended metadata: `force`, `level`, `mechanic`, `equipment`, `primaryMuscles`, `secondaryMuscles`, `instructions`, `images` (JSON fields)

### UserProfile
- `user` (one-to-one, created lazily), `weight_unit` (`lb`|`kg`, default `lb`) — the Weight Unit preference
- `invite_token` (nullable unique, URL-safe): the Invite Link secret, created on first `GET /api/invite-link/`, replaced on reset; never in `/api/profile/`
- `social_seen_at` (nullable datetime): last time the Friends tab was opened; Kudos received after it count on the tab badge (null = all)

### BodyWeightEntry
- `user`, `date` (DateField), `weight` (Decimal, 0.1 precision, >0), `weight_unit` (`lb`|`kg`, as entered per ADR 0002); unique per (user, date): posting an existing date replaces it
- Used only via the Body Weight Used snapshot on Bodyweight Exercise rows (see PerformedExercise); never read live for past sets

### Friendship / FriendRequest (social, ADR 0004)
- `Friendship`: one row per pair (`user_low` < `user_high` by id, unique); unfriend deletes it (both sides)
- `FriendRequest`: `from_user`, `to_user`, `created_at`, unique (from, to); deleted on accept/decline/cancel (decline silent)
- `Kudos`: `user`, `workout` (cascade), `created_at`, unique (user, workout); kept after unfriend but only counted/listed while the giver is a friend of the owner (`visible_kudos()` in `services/feed_service.py`)
- `services/friendship_service.py`: `is_self_or_friend(viewer, owner)` = the one cross-user read check; other users appear only as `PublicUserSerializer` `{id, username}`. Existing endpoints stay owner-only

### Workout
- `user`, `date`, `name` (auto-generated from muscle groups)
- `workout_day` (date, ADR 0005): the local date where the user was; sent by the client on create (missing → New York date of `date`), never changes. All day/week grouping and day labels use it, never `date`; `date` must stay within a day of it
- `saved_at` (server only): when it was saved; decides whether it can reach a Strength Goal
- `total_volume` (precomputed: Σ reps × weight, always in lb — each row converted from its `weight_unit` first)

### PerformedExercise
- `workout`, `exercise`, `sets`
- `reps_per_set` (JSON array, e.g., `[10, 8, 8]`)
- `weights_per_set` (JSON array, e.g., `[135, 135, 135]`), in the row's `weight_unit`
- `weight_unit` (`lb`|`kg`, ADR 0002): unit the weights were entered in; required for strength (frontend `api.js` sends lb when a draft row has none), null/rejected for cardio
- Cardio fields (ADR 0001): nullable `duration_sec` (>0), `distance` (2 dp, >0) + `distance_unit` (`mi`|`km`, given together with distance). A cardio row has `sets=0`, `reps_per_set=[]`, `weights_per_set=[]` (adds 0 volume); strength rows have no cardio fields
- `body_weight_used` + `body_weight_used_unit` (read-only snapshot, ADR 0003): Bodyweight Exercise rows get the user's Body Weight Entry on/before the workout's date at save; set load = share/100 × it (in row unit) + logged (added) weight (`set_load` in `services/performed_exercise_service.py`, `utils/setLoad.js`); null (legacy/no entry) → logged weight only. Reads "10 × BW" / "10 × BW + 25 lb"
- `superset_group` (nullable int; members of one superset share it within a workout; ≥2 members, no duplicate exercise — also on TemplateExercise)

### HabitGoal / Break (private)
- `HabitGoal`: `starts_on` (Monday), `days_per_week` (1-7, null = no goal from then); one row per change. A change applies at once in the very first goal's first week, else next Monday
- `Break`: `starts_on` (Monday), `weeks` (1-4); at least one week between Breaks
- Week Status and Streak are computed in `services/habit_goal_service.py`, never stored

### StrengthGoal (private)
- `exercise`, `weight` + `weight_unit` as entered (added weight for a Bodyweight Exercise), `reps` (1-12), optional `deadline`, best and body weight at creation
- `counts_from` (moves when the target changes), `reached_workout`, `reached_on`: kept by `StrengthGoalService.sync_reached`. A new path that writes or deletes performed exercises must call it in the same transaction, and `lock_goals` before its first write if it changes or deletes logged sets
- Lift Trend and projection: `services/lift_trend_service.py`

### NextStepDismissal (private)
- `topic` (`habit` | `lift:<exercise id>` | `muscle:<group>`), `count`, `last_dismissed_on`; a new Strength Goal on the exercise resets its count

## Key Features & UX Patterns

### Workout Logging Flow
1. User taps "+" → ExerciseSelectorPage (filter by muscle group, search; inside a workout at `/log/:draftId/add`). Logger routes: workout `/log/:draftId`, exercise or cardio screen `/log/:draftId/exercise/:itemKey`; back from an exercise → workout → the tab it started from; resume lands on the workout (an open exercise always has a Continue row)
2. Select exercise → ExerciseScreen (logged sets list, wheels, "Log set N", rest timer since last set, delete+Undo)
   - Bodyweight Exercise: wheel = "Added weight" (starts 0; legacy last session w/o body_weight_used not prefilled), "Using 195 lb (Dec 8)" line (entry on/before today) → `/body-weight` (draft kept); no entry on/before today → inline weigh-in card (`WeighInCard`, shared `BodyWeightWheels`, saved for local today; Save → "Using … (Today)", Skip hides it for that exercise in this draft, sessionStorage)
3. Done → back to workout (zero sets adds nothing); ← keeps sets in progress
4. Finish workout → saving state (Retry on failure, draft kept) → summary `/workouts/:id/summary` (stats, PRs from the records endpoint: Heaviest / Est. 1RM / bodyweight Most reps / Heaviest added / cardio, vs last same-name workout, Save as template) → Done → Home

### Exercise Detail Page
- `/exercises/:id` (`components/exercises/ExerciseDetailPage.jsx`): opened by tapping the exercise name in the logger's (strength) exercise screen (draft kept via `keepDraft`, back resumes it), the workout view and the finish summary (`PerformedExerciseList` links); back = previous screen
- Data: records endpoint + history endpoint. Strength: best Est. 1RM headline (set + date; bodyweight "10 × BW + 25 lb (load 186 lb)"), % table 100→50% by 5% rounded to 5 lb / 2.5 kg (`utils/exerciseDetail.js`), Est. 1RM chart, PR list newest first, recent sessions ("sets × reps @ weight"). Cardio: PR list, distance chart, sessions, no % table
- States: loading, error (Retry), never done (empty), no eligible set (sessions only). The logger's History dialog is separate and unchanged

### Auto-Naming
Workouts are automatically named based on muscle groups of exercises:
- Single group: "Chest Workout"
- Multiple groups: "Chest and Back Workout"
- Only strength exercises count; cardio-only → "Cardio Workout"; nothing → "Untitled Workout"
- Logic is `generateWorkoutName` in `hooks/useWorkoutLogger.js`
- Home cards show a "Cardio" chip and "+ N min cardio" when a workout has cardio

### Body Weight
- Profile sheet "Body weight" row → `/body-weight` (`components/BodyWeightPage.jsx`, helpers in `utils/bodyWeight.js`): quick add (whole + tenths wheels via `ui/wheel-picker` plus a typed readout (always one decimal), prefilled from last entry in the preference or the wheel start 160 lb / 70 kg; date pill "Today"/"Yesterday"/"Tue, Dec 1" over a native date input; same-day replace), change vs 30 days ago (latest minus most recent entry on/before 30 days before the latest; hidden if none), all-time chart (a "log another weigh-in" hint with one entry), list with delete + Undo

### Friends
- Bottom nav: Home | Progress | Friends. Friends tab badge (`hooks/useSocialBadge.js`, `9+` cap) = incoming requests + new Kudos, refreshed on route change / window focus; on `/friends` it POSTs seen first (Kudos part clears, requests count until handled). `/friends` = Feed (`components/friends/FeedPage.jsx`): own + friends' workouts newest first, Load more (20/page); Feed Item card = avatar + username, name, relative date, "N exercises · N sets · volume" (viewer's unit), "+ N min cardio" chip; PR badges (`friends/PrBadges.jsx`, first 3 then "+N more"; the workout view lists all); Kudos toggle under the card link (friends' items; own card only "N Kudos", no button; `friends/KudosButton.jsx`, optimistic, reverted on failure); no friends → "Add friends" empty state (own items still listed); Feed Item tap → `/friends/workouts/:id` (`components/friends/FriendWorkoutPage.jsx`): read-only, `PerformedExerciseList` `social` mode (no exercise links, unit-labelled sets, bodyweight rows "10 × BW + 25 lb" via `uses_body_weight` with no per-exercise volume), no actions but the Kudos toggle (own workout: `is_own` → normal mode, no toggle), Kudos section lists who gave (public user shape), 404 → "Workout not available"; header "Manage friends" → `/friends/manage` (`components/friends/FriendsPage.jsx`, TopBar back → Feed): add by exact username (inline result/error), Requests (Accept/Decline), Sent (Cancel), Friends (Unfriend with confirm). Initials avatar `ui/user-avatar.jsx` takes the public user shape
- Invite Link card on `/friends/manage` (copy + reset with confirm). `/invite/:token` (`friends/InviteRedeemPage.jsx`, outside RequireAuth): token kept in sessionStorage (`utils/inviteLink.js`, 1h TTL, cleared on logout / give-up) until a definitive answer; logged out → `/auth` (shows an invite hint), after login/register `postAuthPath()` returns to the invite; messages for friends / already_friends / own_link / invalid, Retry on network failure

### Progress (`/analytics`)
Order in `analytics/tabs/OverallProgressTab.jsx`; everything under the first card stays hidden until the top cards have answers (max 800 ms), so the page never jumps. Tone: point things out, never annoy: no red or warning colors, badges or popups; a missed week shows only its count. Terms are defined in `CONTEXT.md`.
- **Weekly goal** (`cards/HabitGoalCard.jsx`, words in `utils/habitGoal.js`): ring, Week Status, day dots, Streak row; goal and Breaks are edited in its dialog. Without a goal: a setup card, "Not now" remembered per user in localStorage
- **Worth a look** (`cards/NextStepCard.jsx`, words in `utils/nextStep.js`): at most one Next Step; "Not now" hides the topic 14 days and everything else that day, three times = for good. Quiet on a Break, the week after (habit excepted) and while the setup card asks
- **Strength goals** (`cards/StrengthGoalsCard.jsx`; `/goals/new`, `/goals/:id`, `/goals/reached`; exercise selector `?for=goal`): up to 3 active, best set, bar from the best at creation, 12-week line, Lift Trend, projected month. Reaching one shows once on the finish summary
- **Consistency** (`cards/ConsistencyCard.jsx`): days trained per week, 3M/6M, average over full weeks incl. empty ones, each week judged by the goal it had; links to `/analytics/volume` (Weekly Volume)
- **Muscle balance** (`cards/MuscleBalanceCard.jsx`, decorative map `charts/BodyMap.jsx`): six groups against the user's usual; the list is the text equivalent
- **Recent records** (`cards/RecentRecordsCard.jsx`): newest PRs, one per exercise per workout

## API Endpoints

```
# Auth
POST /api/login/              # Get JWT tokens
POST /api/login/refresh/      # Refresh access token
POST /api/register/           # Create account

# Profile
GET/PATCH   /api/profile/         # current user's preferences: { weight_unit: 'lb'|'kg' }

# Body weight (user-scoped)
GET    /api/body-weight/          # newest first: [{ id, date, weight, weight_unit }]
POST   /api/body-weight/          # { date, weight, weight_unit }: 201 created | 200 replaced same-date entry
DELETE /api/body-weight/{id}/

# Social (users only as { id, username })
GET    /api/friends/                      # { friends: [user] (by username), incoming: [{id, from, created_at}], outgoing: [{id, to, created_at}] }
DELETE /api/friends/{user_id}/            # unfriend (404 if not friends)
POST   /api/friend-requests/              # { username } iexact: 201 {status: requested, request} | 200 pending (idempotent) |
                                          #   201 {status: friends, user} (crossing request) | 404 unknown | 400 self / already friends
POST   /api/friend-requests/{id}/accept/  # recipient only (else 404) → {status: friends, user}
POST   /api/friend-requests/{id}/decline/ # recipient only, 204
DELETE /api/friend-requests/{id}/         # sender cancels, 204
GET    /api/invite-link/                  # { token } (created on first call)
POST   /api/invite-link/reset/            # { token } new; old stops working at once
POST   /api/invite-link/{token}/redeem/   # always 200 { status: friends|already_friends|own_link|invalid, user|null } (inactive owner → invalid)
GET    /api/feed/?page=N                  # 20/page, viewer + friends only (services/feed_service.py), date desc, id desc:
                                          #   { results: [{workout_id, user, date, name, exercise_count, total_sets, total_volume (lb),
                                          #   cardio_duration_sec, prs, kudos_count, kudoed_by_me, is_own}], next: N+1|null, has_friends };
                                          #   bad page → 400; no body weight fields
                                          #   prs = [{exercise_id, exercise_name, kind, value|null, unit}]: records endpoint's PRs of that workout
                                          #   (feed_service.workout_prs, batched per page, never stored); friend's bodyweight e1rm value null
GET    /api/feed/workouts/{id}/           # own/friend's whole workout read-only (else 404, never 403): { workout_id, user, date, name,
                                          #   total_volume (lb), is_own, performed_exercises: [{ id, exercise {id,name,muscle_group,category,
                                          #   body_weight_share}, sets, reps/weights_per_set, weight_unit, superset_group, cardio fields,
                                          #   uses_body_weight }], prs (as feed), kudos_count, kudoed_by_me, kudos: [user] }; never Body Weight Used (flag only)
PUT/DELETE /api/feed/workouts/{id}/kudos/ # give / take back, idempotent → { kudos_count, kudoed_by_me, kudos: [user] };
                                          #   own workout → 400 own_workout; not visible → 404
GET    /api/social/badge/                 # { incoming_requests, new_kudos } (visible Kudos on own workouts after social_seen_at)
POST   /api/social/seen/                  # social_seen_at = now (204); clears new_kudos only

# Resources
GET/POST    /api/workouts/        # POST may nest performed_exercises (created atomically, incl. superset_group)
GET         /api/workouts/?summary=1   # Home list: id, date, name, total_volume, cardio_duration_sec
GET/PATCH/DELETE /api/workouts/{id}/
GET/POST    /api/exercises/
GET         /api/exercises/{id}/history/?limit=20   # user's sessions of it, newest first (incl. weight_unit, body_weight_used(_unit))
GET         /api/exercises/{id}/records/   # user's Personal Records, computed on the fly (records_service.py):
            #   best_e1rm {value (lb), set {weight, reps, weight_unit as entered, body_weight_share, body_weight_used(_unit)}, workout_id, date} | null
            #   prs [{workout_id, date, kind heaviest|e1rm|distance|pace, value, previous_best, unit}] chronological;
            #     Bodyweight Exercise: kinds reps (unit 'reps') | added (BW-used rows, added > 0) | e1rm (on load), no heaviest
            #     PR = visibly (0.1 lb+kg) beats all workouts before it (ordered by date, id); first workout never a PR
            #   series [{workout_id, date, value}] per workout: best est. 1RM (lb) | longest distance (km); series_unit
            #   Est. 1RM = Epley w×(1+reps/30), 1 rep = w, none for reps>12 or w=0
GET/POST    /api/performed-exercises/

# Goals (private; `today` = the client's local date: in the query, but in the body of strength-goal writes and dismiss)
GET/PUT/DELETE /api/habit-goal/?today=      # PUT { days_per_week }. All answer { days_per_week, pending|null, week: { starts_on, workout_days, done,
            #   status: done|on_track|last_chance|missed|break|null }, streak: { current, longest, forgiven, recent: { met, of } }|null,
            #   break: { id, starts_on, ends_on, weeks }|null, suggested_days_per_week }
POST        /api/habit-goal/breaks/         # { starts_on, weeks }; PATCH { weeks } / DELETE .../breaks/{id}/ ; same answer as above
GET/POST    /api/strength-goals/            # ?today= ; active only; trend rising|stalled|falling|unknown, projected_month,
            #   deadline_outlook ahead|behind|null, points (lb); 400 goal_limit | already_lifted
GET/PATCH/DELETE /api/strength-goals/{id}/
GET         /api/strength-goals/best/?exercise_id=&today=   # { best, lifted } for the goal form
GET         /api/strength-goals/reached/    # newest first; POST /api/workouts/ also returns reached_goals
GET         /api/next-step/?today=          # { next_step: null | { kind: habit|lift|muscle, topic, + that kind's facts } }
POST        /api/next-step/dismiss/         # { topic, today } → 204

# Analytics
GET /api/analytics/weekly-volume/?start_date=&end_date=
GET /api/analytics/weekly-frequency/?start_date=&end_date=   # per week: week, workoutCount, dayCount, goal (that week's, or null)
            # both: whole Monday-Sunday weeks, empty ones as zero, incl. the current week
GET /api/analytics/muscle-balance/?today=   # { groups: [{ muscle_group, recent_sets, usual_sets|null, last_trained|null, days_since|null,
            #   state: above|usual|less|resting|none|new }] }; main muscle 1 set, secondary groups 0.5; thresholds in muscle_balance_service.py
GET /api/analytics/recent-records/          # { records: [{ exercise_id, exercise_name, kind, value, previous_best, unit, set|null, workout_id, workout_day }] }, newest 8
# volumes from analytics and total_volume are in lb; the frontend converts to the preference
```

## Code Conventions

### Frontend
- Components use `.jsx` extension
- UI primitives in `components/ui/` follow shadcn/ui patterns
- Feature components organized by domain (`analytics/`, `workoutLogger/`)
- Custom hooks in `hooks/` for reusable logic
- Context providers for global state (Auth, Workout, Exercise, Preferences, Navigation)
- Navigation (ADR 0009): `contexts/NavigationContext.jsx` owns history. Use `useNav()` (`go`, `replace`, `back({ fallback, to, steps })`), `useBack`, `Redirect`, `useScreenState(key, initial)` (in-page state per history entry: segments, Show all), `useSheetState(name)`; never `useNavigate`, `<Navigate>` or `window.history` (ESLint blocks them, `src/__tests__/lint.test.js`). Screens are back steps; sheets/dialogs/menus (`ui/overlay-root.jsx` `withOverlay`) are not. Redirects replace. Raw Radix Dialog/AlertDialog/Popover/Select only inside `components/ui/`. Lint with `npx eslint src --ext .js,.jsx`
- Nav trace: 7 taps on the Profile sheet version line (or localStorage `navTrace=1`) → "Copy trace" row; `utils/navTrace.js`, last 300 events, kept in sessionStorage, invite tokens masked
- Weight Unit: `PreferencesContext` loads `/api/profile/` after login (cached in localStorage `weightUnit`); `useWeightUnit()` → `'lb'|'kg'` (lb without provider). Every weight/volume display goes through `utils/weight.js` (`formatWeight`, `formatVolume`, `convertWeight`); wheel per-unit steps/defaults in `utils/setEntry.js` (kg: 1.25|2.5, start 20, max 500; lb: 2.5|5, 45, 1000). A started exercise keeps its unit if the preference changes
- Shared formatting helpers live in `frontend/src/utils/` (e.g. `formatShortDate` in `formatDate.js`: ISO date → `"Nov 28"` for the current year, `"Nov 28, 2025"` otherwise, `''` for missing/invalid input)

### Backend
- ViewSets in `views.py`, business logic in `services/`
- Custom permissions in `permissions/`
- Analytics calculations in `analytics.py`
- JWT tokens stored in localStorage on frontend

## Development Notes

### Environment Variables
```bash
# Backend (.env)
DB_NAME=postgres
DB_USER=postgres
DB_PASSWORD=your_password
DB_HOST=localhost
DB_PORT=5432

# Frontend (.env.development)
REACT_APP_API_URL=http://127.0.0.1:8000
```

### Common Tasks

**Adding a new exercise field:**
1. Update `Exercise` model in `backend/workouts/models.py`
2. Create migration: `python manage.py makemigrations`
3. Update serializer in `serializers.py`
4. Update frontend types/API calls as needed

**Adding a new analytics endpoint:**
1. Add calculation function in `backend/workouts/analytics.py`
2. Create view in `backend/workouts/api/analytics/`
3. Add URL route
4. Create frontend API function in `api.js`
5. Create chart/card component in `components/analytics/`

**Modifying the workout logger flow:**
- Main orchestration: `hooks/useWorkoutLogger.js`
- Routes + URL↔draft sync: `components/workoutLogger/WorkoutLoggerPage.jsx` (tests render through `testUtils/loggerRoutes.jsx`)
- Exercise screen: `components/workoutLogger/ExerciseScreen.jsx` (shared `ui/top-bar`, `ui/bottom-action-bar`, `ui/undo-toast`)
- Exercise selection: `components/workoutLogger/ExerciseSelectorPage.jsx`

## Known Limitations / TODOs

- **Workout details are prefetched one request per workout** (`WorkoutContext.jsx`): grows with history
- **No edit mode**: Can't modify completed workouts or individual sets after saving
- **Exercise details**: Exercise images/instructions exist in data model but aren't displayed in UI (not on the exercise detail page either)
- **Cardio screen** title doesn't link to the detail page (its in-progress fields are kept per item via useFormMemory, not in the draft)

## Testing

Backend tests run on an in-memory SQLite DB (switch in `backend/settings/base.py` when argv is `manage.py test`; migration 0006 skips its GitHub exercise download via `POPULATE_EXERCISES_FROM_NETWORK = False`), so no Supabase/VPN/network needed and no `--keepdb`.

UI atlas (`tools/ui_atlas/`, README): screenshots every page/sheet state plus back checks (open, back, same screen + scroll, no dead steps). `--changed <range>` runs only affected states, `--snapshot` restores the seeded DB.

```bash
# Backend
python manage.py test

# Frontend
npm test
```

Frontend tests must pass in any time zone (`TZ=Asia/Makassar npm test`).

## Deployment

Every push to `main` runs the tests and deploys to Fly (`.github/workflows/deploy.yml`, secret `FLY_API_TOKEN`), which also migrates the live database. During a deploy the previous release still runs on the new schema: a new NOT NULL column on an existing table needs `db_default`.

## Useful Debugging

- API docs: `http://localhost:8000/api/docs/` (Swagger UI)
- Django admin: `http://localhost:8000/admin/`
- Frontend stores JWT in `localStorage` as `access` and `refresh` keys
