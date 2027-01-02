import api from './apiClient'
import { rowPayload } from './utils/workoutEdit';

const API_BASE = process.env.REACT_APP_API_URL

export const getExercises = async () => {
  const response = await api.get(`${API_BASE}/api/exercises/`)
  return response.data
}

// One exercise with its How to: instructions, images and note (the list only says has_how_to)
export const getExercise = async (exerciseId) => {
  const response = await api.get(`${API_BASE}/api/exercises/${exerciseId}/`);
  return response.data;
};

// The owner's note on a custom exercise, at most 500 characters ("" clears it)
export const updateExerciseNote = async (exerciseId, note) => {
  const response = await api.patch(`${API_BASE}/api/exercises/${exerciseId}/`, { note });
  return response.data;
};

export const getExerciseHistory = async (exerciseId, limit = 20) => {
  const response = await api.get(`${API_BASE}/api/exercises/${exerciseId}/history/`, {
    params: { limit },
  })
  return response.data
}

// Current user's Personal Records of one exercise (computed server-side; weights in lb):
// { exercise_id, best_e1rm, prs: [{ workout_id, date, kind, value, previous_best, unit, set }], series, series_unit }
// today: local 'YYYY-MM-DD', the end of the 90 days the Current Est. 1RM looks at
export const getExerciseRecords = async (exerciseId, today) => {
  const response = await api.get(`${API_BASE}/api/exercises/${exerciseId}/records/`, { params: { today } })
  return response.data
}

// Current user's profile: { weight_unit: 'lb' | 'kg' }
export const getProfile = async () => {
  const response = await api.get(`${API_BASE}/api/profile/`)
  return response.data
}

export const updateProfile = async (data) => {
  const response = await api.patch(`${API_BASE}/api/profile/`, data)
  return response.data
}

// Body Weight Entries, newest first: [{ id, date: 'YYYY-MM-DD', weight, weight_unit }] (weight in the unit entered)
export const getBodyWeightEntries = async () => {
  const response = await api.get(`${API_BASE}/api/body-weight/`)
  return response.data
}

// Create, or replace the entry already on that date: { date, weight, weight_unit } → entry
export const saveBodyWeightEntry = async (entry) => {
  const response = await api.post(`${API_BASE}/api/body-weight/`, entry)
  return response.data
}

export const deleteBodyWeightEntry = async (id) => {
  await api.delete(`${API_BASE}/api/body-weight/${id}/`)
}

export const getWorkouts = async () => {
  const response = await api.get(`${API_BASE}/api/workouts/`)
  return response.data
}

export const getWorkoutSummaries = async () => {
  const response = await api.get(`${API_BASE}/api/workouts/?summary=1`)
  return response.data
}

export const getWorkoutDetail = async (workoutId) => {
  const response = await api.get(`${API_BASE}/api/workouts/${workoutId}/`)
  return response.data
}

export const createWorkout = async (date, name, total_volume) => {
  const response = await api.post(`${API_BASE}/api/workouts/`, { date, name, total_volume })
  return response.data
}

// category: "cardio" makes a Cardio exercise; anything else (default) is Strength.
// body_weight_share (10..100 step 10, strength only) makes a Bodyweight Exercise; fixed once created.
// equipment: "barbell" lets it earn Milestones; left out (undefined) = none on create, unchanged on update.
export const createCustomExercise = async ({ name, muscle_group, category = "strength", body_weight_share = null, equipment }) => {
  const response = await api.post(`${API_BASE}/api/exercises/`, {
    name,
    muscle_group,
    category,
    equipment,
    ...(body_weight_share != null ? { body_weight_share } : {}),
  });
  return response.data;
};

export const updateCustomExercise = async (exerciseId, { name, muscle_group, equipment }) => {
  const response = await api.patch(`${API_BASE}/api/exercises/${exerciseId}/`, { name, muscle_group, equipment });
  return response.data;
};

// Creates the workout and its performed exercises in one request (saved atomically server-side).
// Each exercise: { exercise, sets, reps_per_set, weights_per_set, superset_group? }; entries
// sharing a superset_group form one superset (2+ members, no repeated exercise).
// workout_day: the user's local date ('YYYY-MM-DD'), kept as the Workout Day.
export const createWorkoutWithExercises = async (date, performedExercises, name, total_volume, workout_day) => {
  const response = await api.post(`${API_BASE}/api/workouts/`, {
    date,
    name,
    total_volume,
    workout_day,
    performed_exercises: performedExercises.map(rowPayload),
  })
  return response.data
}

// Gives a saved workout this name and exactly these exercises (editContents in utils/workoutEdit.js). Answers the
// workout plus `reached_goals`; 409 with the newest `workout` when it isn't `contents.version` any more.
export const replaceWorkoutContents = async (workoutId, contents) => {
  const response = await api.put(`${API_BASE}/api/workouts/${workoutId}/contents/`, contents);
  return response.data;
};

export const deleteWorkout = async (workoutId) => {
  const response = await api.delete(`${API_BASE}/api/workouts/${workoutId}/`);
  return response.data;
};

export const updateWorkout = async (workoutId, data) => {
  const response = await api.patch(`${API_BASE}/api/workouts/${workoutId}/`, data);
  return response.data;
};

// Weekly analytics take local dates ('YYYY-MM-DD'); endDate = today, so the last week is the current one.
export const getWeeklyFrequencyAnalytics = async (startDate, endDate, config = {}) => {
  const response = await api.get(
    `analytics/weekly-frequency/?start_date=${startDate}&end_date=${endDate}`,
    config
  );
  return response.data;
};

// Weekly Sets per muscle group against the user's own usual:
// { groups: [{ muscle_group, recent_sets, usual_sets|null, last_trained|null, days_since|null,
//   state: 'above'|'usual'|'less'|'resting'|'none'|'new',
//   level: 'focus'|'normal'|'maintain'|'off', goal (sets in 7 days)|null, suggested (not picked by the user) }],
//   order: [muscle_group] what to train first, next_area: muscle_group|null }
export const getMuscleBalance = async (today) => {
  const response = await api.get(`${API_BASE}/api/analytics/muscle-balance/`, { params: { today } });
  return response.data;
};

// Set Goal of one muscle group; level: 'focus'|'normal'|'maintain'|'off', today: local 'YYYY-MM-DD'.
// Applies at once and answers like getMuscleBalance.
export const saveSetGoal = async (group, level, today) => {
  const response = await api.put(`${API_BASE}/api/set-goals/${group}/`, { level, today });
  return response.data;
};

// The Area page of one muscle group; today: local 'YYYY-MM-DD'. { muscle_group, state (as getMuscleBalance),
// recent_sets (last 7 days), usual_sets|null, weeks: [{ ends_on, sets }] 8 windows of 7 days, oldest first,
// the last one ends today (= recent_sets) }
export const getArea = async (group, today) => {
  const response = await api.get(`${API_BASE}/api/analytics/areas/${group}/`, { params: { today } });
  return response.data;
};

// The Session Glance of one own workout (summary card of the workout view); today: local 'YYYY-MM-DD'.
// { volume, lifts, areas }: see utils/sessionGlance.js
export const getWorkoutGlance = async (id, today) => {
  const response = await api.get(`${API_BASE}/api/workouts/${id}/glance/`, { params: { today } });
  return response.data;
};

// The best real set of each exercise, best first; today: local 'YYYY-MM-DD'. { lifts, bodyweight, cardio }, each
// [{ exercise_id, exercise_name, set: { weight, reps, weight_unit }, workout_day, is_new }]; bodyweight rows also
// have kind 'added'|'reps', lifts milestone: { kind: 'body_weight'|'plates' (a side), value } | null, cardio rows entry: { distance, distance_unit, duration_sec } instead of set
export const getBestLifts = async (today) => {
  const response = await api.get(`${API_BASE}/api/analytics/best-lifts/`, { params: { today } });
  return response.data;
};

export const getTemplates = async () => {
  const response = await api.get(`${API_BASE}/api/templates/`);
  return response.data;
};

export const getTemplate = async (templateId) => {
  const response = await api.get(`${API_BASE}/api/templates/${templateId}/`);
  return response.data;
};

// exercises: ordered [{ exercise_id, target_sets }]
export const createTemplate = async ({ name, exercises }) => {
  const response = await api.post(`${API_BASE}/api/templates/`, { name, exercises });
  return response.data;
};

export const deleteTemplate = async (templateId) => {
  const response = await api.delete(`${API_BASE}/api/templates/${templateId}/`);
  return response.data;
};

// --- Strength Goals (private, at most three) ---
// A goal: { id, exercise: { id, name, muscle_group, category, body_weight_share }, weight, weight_unit, reps,
// deadline, created_at, best (as records' best_e1rm) | null, start_e1rm, target_e1rm (lb | null), progress (0-100) }

// today: local 'YYYY-MM-DD'. Each goal also has its Lift Trend: trend 'rising'|'stalled'|'falling'|'unknown',
// projected_month 'YYYY-MM' | null, deadline_outlook 'ahead'|'behind'|null, points [{ workout_day, value (lb) }]
export const getStrengthGoals = async (today) => {
  const response = await api.get(`${API_BASE}/api/strength-goals/`, { params: { today } });
  return response.data;
};

// Goals reached, newest first: [{ id, exercise, weight, weight_unit, reps, reached_on 'YYYY-MM-DD', workout_id }].
// createWorkout's response has the same as `reached_goals`: those the new workout reached
export const getReachedStrengthGoals = async () => {
  const response = await api.get(`${API_BASE}/api/strength-goals/reached/`);
  return response.data;
};

export const getStrengthGoal = async (goalId) => {
  const response = await api.get(`${API_BASE}/api/strength-goals/${goalId}/`);
  return response.data;
};

// For a new goal on this exercise: { best, lifted }. best: what it would start from (as a goal's `best`);
// lifted: the heaviest weight already lifted for those reps { weight, weight_unit, reps }. Either may be null.
// today: local 'YYYY-MM-DD'
export const getStrengthGoalBest = async (exerciseId, today) => {
  const response = await api.get(`${API_BASE}/api/strength-goals/best/`, { params: { exercise_id: exerciseId, today } });
  return response.data;
};

// goal: { exercise_id, weight, weight_unit, reps, deadline | null, today (local 'YYYY-MM-DD') };
// a refusal (400: fourth goal, already lifted) carries error.message for display
export const createStrengthGoal = async (goal) => {
  const response = await api.post(`${API_BASE}/api/strength-goals/`, goal);
  return response.data;
};

// As createStrengthGoal without exercise_id (the exercise is fixed)
export const updateStrengthGoal = async (goalId, changes) => {
  const response = await api.patch(`${API_BASE}/api/strength-goals/${goalId}/`, changes);
  return response.data;
};

export const deleteStrengthGoal = async (goalId) => {
  await api.delete(`${API_BASE}/api/strength-goals/${goalId}/`);
};

// --- Social (users appear only as the public shape { id, username }) ---

// { friends: [user], incoming: [{ id, from: user, created_at }], outgoing: [{ id, to: user, created_at }] }
export const getFriends = async () => {
  const response = await api.get(`${API_BASE}/api/friends/`);
  return response.data;
};

export const unfriend = async (userId) => {
  await api.delete(`${API_BASE}/api/friends/${userId}/`);
};

// → { status: 'requested'|'pending', request } | { status: 'friends', user };
// errors (404 unknown, 400 self/already friends) carry error.message for display
export const sendFriendRequest = async (username) => {
  const response = await api.post(`${API_BASE}/api/friend-requests/`, { username });
  return response.data;
};

export const acceptFriendRequest = async (requestId) => {
  const response = await api.post(`${API_BASE}/api/friend-requests/${requestId}/accept/`);
  return response.data;
};

export const declineFriendRequest = async (requestId) => {
  await api.post(`${API_BASE}/api/friend-requests/${requestId}/decline/`);
};

export const cancelFriendRequest = async (requestId) => {
  await api.delete(`${API_BASE}/api/friend-requests/${requestId}/`);
};

// Feed page (1-based, 20 per page): { results: [{ workout_id, user, date, name, exercise_count, total_sets,
// total_volume (lb), cardio_duration_sec, prs, kudos_count, kudoed_by_me, reactions, my_reaction (as setReaction),
// comment_count, latest_comment: { user, text, created_at } | null, is_own }], next: page | null, has_friends,
// only on page 1: crew_moments: [{ starts_on, day, crew_name, trained_days, target }] (weeks the Crew reached its target),
// challenge_moments: [{ starts_on, day, crew_name, kind, amount, muscle_group }] (reached challenges the user is in) }
// prs (also on getFeedWorkout): [{ exercise_id, exercise_name, kind, value | null, unit }]; weights in lb;
// value null = a friend's bodyweight Est. 1RM (body weight privacy)
export const getFeed = async (page = 1) => {
  const response = await api.get(`${API_BASE}/api/feed/`, { params: { page } });
  return response.data;
};

// The friends row, you first: [{ user, is_self, latest_id (of the newest item) | null, latest_day | null,
// items: [as in getFeed's results], the workouts of the last day, oldest first }]
export const getStories = async () => {
  const response = await api.get(`${API_BASE}/api/feed/stories/`);
  return response.data.people;
};

// A friend's workouts only, as getFeed without crew_moments and challenge_moments; 404 = not a friend.
export const getFriendFeed = async (userId, page = 1) => {
  const response = await api.get(`${API_BASE}/api/feed/`, { params: { user: userId, page } });
  return response.data;
};

// A friend's last four weeks: { user, weeks: [{ starts_on (Monday), trained_days: [date] }] }, oldest first, the last
// is the week of `today` (the user's local date). 404 = not a friend.
export const getFriendPage = async (userId, today) => {
  const response = await api.get(`${API_BASE}/api/friends/${userId}/page/`, { params: { today } });
  return response.data;
};

// Invite Link: { token } (created on first call)
export const getInviteLink = async () => {
  const response = await api.get(`${API_BASE}/api/invite-link/`);
  return response.data;
};

// → { token }: the old link stops working at once
export const resetInviteLink = async () => {
  const response = await api.post(`${API_BASE}/api/invite-link/reset/`);
  return response.data;
};

// → { status: 'friends'|'already_friends'|'own_link'|'invalid', user: { id, username } | null }
export const redeemInviteLink = async (token) => {
  const response = await api.post(`${API_BASE}/api/invite-link/${encodeURIComponent(token)}/redeem/`);
  return response.data;
};

// A whole workout, own or a friend's, read-only: { workout_id, user, date, name, total_volume (lb; a friend's counts logged weights only, as in getFeed), is_own,
// performed_exercises: [{ id, exercise: { id, name, muscle_group, category, body_weight_share }, sets,
// reps_per_set, weights_per_set, weight_unit, superset_group, duration_sec, distance, distance_unit,
// uses_body_weight }], prs (as getFeed), and the fields of setReaction }. Never Body Weight Used.
// 404 = not available (deleted / not friends).
export const getFeedWorkout = async (workoutId) => {
  const response = await api.get(`${API_BASE}/api/feed/workouts/${workoutId}/`);
  return response.data;
};

// The viewer's reaction to a friend's workout: kind 'kudos' | 'strong' | 'fire', or null to take it back. Idempotent.
// → { reactions: { kind: count }, my_reaction: kind | null, reacted_by: [{ user, kind }], and over all kinds
// kudos_count, kudoed_by_me, kudos: [user] }. Own workout → 400, not visible → 404.
export const setReaction = async (workoutId, kind) => {
  const url = `${API_BASE}/api/feed/workouts/${workoutId}/kudos/`;
  const config = { timeout: 10000 }; // later taps wait for this one
  const response = kind ? await api.put(url, { kind }, config) : await api.delete(url, config);
  return response.data;
};

// Comments on an own or a friend's workout (else 404), oldest first: [{ id, user, text, created_at, can_delete,
// is_friend, parent_id | null (the comment it is under), reply_to: user | null, like_count, liked_by_me }]
export const getComments = async (workoutId) => {
  const response = await api.get(`${API_BASE}/api/feed/workouts/${workoutId}/comments/`);
  return response.data.comments;
};

// → the comment (as getComments). Sending the same `clientId` (a UUID) again gives the comment it made the first time.
// `replyTo`: the id of the comment or reply it answers; not there any more → 404 comment_gone.
// Too many in a minute → 429 with a message.
export const postComment = async (workoutId, text, clientId, replyTo = null) => {
  const url = `${API_BASE}/api/feed/workouts/${workoutId}/comments/`;
  const response = await api.post(
    url, { text, client_id: clientId, ...(replyTo && { reply_to: replyTo }) }, { timeout: 15000 }
  );
  return response.data;
};

// One's own, or any on one's own workout; its replies go with it. 204; already gone → 404.
export const deleteComment = async (workoutId, commentId) => {
  await api.delete(`${API_BASE}/api/feed/workouts/${workoutId}/comments/${commentId}/`, { timeout: 15000 });
};

// Both idempotent → { like_count, liked_by_me }. Own comment → 400, not visible → 404.
const likeUrl = (workoutId, commentId) => `${API_BASE}/api/feed/workouts/${workoutId}/comments/${commentId}/like/`;
export const likeComment = async (workoutId, commentId) => {
  const response = await api.put(likeUrl(workoutId, commentId), {}, { timeout: 10000 });
  return response.data;
};
export const unlikeComment = async (workoutId, commentId) => {
  const response = await api.delete(likeUrl(workoutId, commentId), { timeout: 10000 });
  return response.data;
};

// Friends tab badge: { incoming_requests, crew_invitations, new_kudos, new_comments } (new: since the tab was last opened).
/** What friends did, the last 30 days: { requests, invitations, items, unseen }. Asking clears nothing. */
export const getSocialActivity = async () => {
  const response = await api.get(`${API_BASE}/api/social/activity/`);
  return response.data;
};

export const getSocialBadge = async () => {
  const response = await api.get(`${API_BASE}/api/social/badge/`);
  return response.data;
};

// The user opened the Activity: clears the Kudos and comments part of the badge (pending requests keep counting). 204.
// `upTo`: the `as_of` of the list shown, so later news still counts; without it everything until now is seen.
export const markSocialSeen = async (upTo) => {
  await api.post(`${API_BASE}/api/social/seen/`, upTo ? { up_to: upTo } : {});
};

// Habit Goal and this week against it; `today` = the local date (YYYY-MM-DD). All three answer
// { days_per_week | null, pending: { days_per_week | null (= goal ends), starts_on } | null,
//   week: { starts_on, workout_days, done, status: 'done'|'on_track'|'last_chance'|'missed'|null },
//   suggested_days_per_week | null }
export const getHabitGoal = async (today) => {
  const response = await api.get(`${API_BASE}/api/habit-goal/`, { params: { today } });
  return response.data;
};

export const setHabitGoal = async (daysPerWeek, today) => {
  const response = await api.put(`${API_BASE}/api/habit-goal/`, { days_per_week: daysPerWeek }, { params: { today } });
  return response.data;
};

export const removeHabitGoal = async (today) => {
  const response = await api.delete(`${API_BASE}/api/habit-goal/`, { params: { today } });
  return response.data;
};

// Break: `startsOn` = a Monday (YYYY-MM-DD), 1-4 weeks. All three answer with the whole habit-goal body.
export const planBreak = async (startsOn, weeks, today) => {
  const response = await api.post(`${API_BASE}/api/habit-goal/breaks/`, { starts_on: startsOn, weeks }, { params: { today } });
  return response.data;
};

export const changeBreak = async (id, weeks, today) => {
  const response = await api.patch(`${API_BASE}/api/habit-goal/breaks/${id}/`, { weeks }, { params: { today } });
  return response.data;
};

export const cancelBreak = async (id, today) => {
  const response = await api.delete(`${API_BASE}/api/habit-goal/breaks/${id}/`, { params: { today } });
  return response.data;
};

// Next Step: the one suggestion on Progress, or null. Every one has a kind and a topic (for "Not now"), plus:
// habit { days_left } | lift { reason 'untrained'|'stalled', exercise, best | null, last_trained, days_since }
export const getNextStep = async (today) => {
  const response = await api.get(`${API_BASE}/api/next-step/`, { params: { today } });
  return response.data.next_step;
};

export const dismissNextStep = async (topic, today) => {
  await api.post(`${API_BASE}/api/next-step/dismiss/`, { topic, today });
};

// Crew. Everything but the dismissal answers the overview: { crew: { id, name, max_members, week_starts_on,
// members: [{ user, trained_days }] (viewer first), invited: [user] (by the viewer) } | null,
// invitations: [{ crew: { id, name }, from: user }], suggest_start }. `today`: the user's local date.
// crew.challenge: { id, kind: 'days'|'sets', amount, muscle_group, starts_on, members (a number), is_in, hidden, can_join,
// can_leave, can_take_back, progress: { done, of } | null, your_days } | null; crew.can_propose_for: a Monday | null.
const crewRequest = async (method, path, today, data) => {
  const response = await api.request({ method, url: `${API_BASE}/api/crew/${path}`, params: { today }, data });
  return response.data;
};

export const getCrew = (today) => crewRequest("get", "", today);
export const startCrew = (name, today) => crewRequest("post", "", today, { name });
export const renameCrew = (name, today) => crewRequest("patch", "", today, { name });
export const leaveCrew = (today) => crewRequest("delete", "", today);
export const inviteToCrew = (userId, today) => crewRequest("put", `invited/${userId}/`, today);
export const withdrawCrewInvitation = (userId, today) => crewRequest("delete", `invited/${userId}/`, today);
export const acceptCrewInvitation = (crewId, today) => crewRequest("post", `invitations/${crewId}/accept/`, today);
export const declineCrewInvitation = (crewId, today) => crewRequest("post", `invitations/${crewId}/decline/`, today);

// A Crew Challenge: { kind, amount, muscle_group (null for days) }. 404: it is gone, or the user's Crew is.
export const proposeChallenge = (challenge, today) => crewRequest("post", "challenges/", today, challenge);
export const joinChallenge = (id, today) => crewRequest("post", `challenges/${id}/me/`, today);
export const leaveChallenge = (id, today) => crewRequest("delete", `challenges/${id}/me/`, today);
export const takeBackChallenge = (id, today) => crewRequest("delete", `challenges/${id}/`, today);

// Which of the Crew's days this week the user's workout was: { crew: { name }, number, target, reached (by this one) }
// | null when it wasn't one (no Crew or target, or its day already counted)
export const getCrewDay = (workoutId, today) => crewRequest("get", `workouts/${workoutId}/`, today);

// "Not now" on the card to start a Crew: suggest_start stays false. 204.
export const dismissCrewStart = async () => {
  await api.post(`${API_BASE}/api/crew/dismiss-start/`);
};

// Sunday recaps. Weeks are named by their Monday; `today`: the user's local date.
// Weeks with a workout, newest first: [{ starts_on, finished, trained_days, workouts }]
export const getRecaps = async (today) => {
  const response = await api.get(`${API_BASE}/api/recaps/`, { params: { today } });
  return response.data.recaps;
};

// One week's recap; 404 when there is none for it
export const getRecap = async (monday, today) => {
  const response = await api.get(`${API_BASE}/api/recaps/${monday}/`, { params: { today } });
  return response.data;
};

// The card for Home: { starts_on, finished, lead, trained_days } | null
export const getRecapCard = async (today) => {
  const response = await api.get(`${API_BASE}/api/recaps/card/`, { params: { today } });
  return response.data;
};

// "Not now" on that card, for that week. 204.
export const dismissRecap = async (monday, today) => {
  await api.post(`${API_BASE}/api/recaps/${monday}/dismiss/`, null, { params: { today } });
};

// --- Notifications (all answer { available, public_key | null, settings: { comments, requests, reactions } }) ---

export const getPush = async () => {
  const response = await api.get(`${API_BASE}/api/push/`);
  return response.data;
};

// Any of { comments, requests, reactions }; for all of the user's devices.
export const updatePushSettings = async (settings) => {
  const response = await api.put(`${API_BASE}/api/push/settings/`, settings);
  return response.data;
};

// This device: { endpoint, keys: { p256dh, auth }, time_zone }. Idempotent.
export const addPushSubscription = async (subscription) => {
  const response = await api.post(`${API_BASE}/api/push/subscriptions/`, subscription);
  return response.data;
};

// 204, also when it's already gone.
export const removePushSubscription = async (endpoint) => {
  await api.post(`${API_BASE}/api/push/subscriptions/remove/`, { endpoint });
};

/**
 * The same for someone logging out, with the tokens they had: not through apiClient, which would use those of the next
 * user and open the login page on a 401. The access token is often too old by then, so it's renewed once.
 */
export const removePushSubscriptionAs = async ({ access, refresh }, endpoint) => {
  const post = (path, body, token) =>
    fetch(`${API_BASE}/api/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify(body),
      keepalive: true, // goes out even if the app is closed right after
    });
  const remove = (token) => post('push/subscriptions/remove/', { endpoint }, token);

  const response = await remove(access);
  if (response.status !== 401 || !refresh) return;
  const renewed = await post('login/refresh/', { refresh });
  if (renewed.ok) await remove((await renewed.json()).access);
};
