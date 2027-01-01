// Who reacted to a workout, in an order and in words.

const FACES = 3;

/** "noah's Legs Workout", "your Legs Workout" */
export const whoseWorkout = ({ is_own, user, name }) =>
  `${is_own ? 'your' : `${user.username}'s`} ${(name || '').trim() || 'Untitled Workout'}`;

/**
 * From an answer that lists everyone (oldest first, the viewer too), the few others to show: as the Feed does, friends
 * first, then the newest. `me`: the viewer's username; not known: nobody is left out.
 */
export function facesFrom({ reacted_by: rows = [] }, me) {
  const others = rows.filter(({ user }) => !me || user.username !== me).reverse();
  return [...others.filter((row) => row.is_friend), ...others.filter((row) => !row.is_friend)].slice(0, FACES);
}

/** Everyone who reacted to a whole workout; an older server only lists who gave Kudos. */
export const everyoneWhoReacted = ({ reacted_by, kudos }) =>
  reacted_by || (kudos || []).map((user) => ({ user, kind: 'kudos' }));

/**
 * "You, Noah and 3 others" in parts, a username as { name }; none for nobody. `others`: some of them, without the viewer;
 * `total`: all, with the viewer.
 */
export function reactionWords({ others, total, mine }) {
  const names = [...(mine ? ['You'] : []), ...others.map(({ user }) => ({ name: user.username }))];
  const all = Math.max(total, names.length);
  if (all === 0) return [];
  if (names.length === 0) return [all === 1 ? '1 person' : `${all} people`];
  const shown = all <= 3 ? names : names.slice(0, 2);
  const left = all - shown.length;
  const parts = left > 0 ? [...shown, `${left} ${left === 1 ? 'other' : 'others'}`] : shown;
  return parts.flatMap((part, i) => {
    if (i === 0) return [part];
    return [i === parts.length - 1 ? ' and ' : ', ', part];
  });
}
