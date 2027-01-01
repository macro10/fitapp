// Words of the Activity sheet.
import { shortWorkoutTitle } from "./shortNames";

const TEXT_MAX = 100; // where the server cuts a comment

const ONE_MUSCLE = { legs: "leg", arms: "arm", shoulders: "shoulder" }; // "leg day"
const SEVERAL = { leg: "legs", arm: "arms", shoulder: "shoulders" }; // "back and shoulders day"

/** "your back day" for an automatic name of one or two muscle groups; any other name doesn't fit in the sentence. */
function yourWorkout(workout) {
  const name = (workout?.name ?? "").trim();
  const short = shortWorkoutTitle(name);
  if (!short || short === name || /^untitled/i.test(name)) return "your workout";
  const groups = short.toLowerCase().split(" + ");
  if (groups[0] === "cardio") return "your cardio session";
  if (groups.length > 2) return "your workout";
  if (groups.length === 1) return `your ${ONE_MUSCLE[groups[0]] ?? groups[0]} day`;
  return `your ${groups.map((g) => SEVERAL[g] ?? g).join(" and ")} day`;
}

function whoReacted({ people, count }) {
  const names = people.slice(0, 2).map((p) => ({ name: p.user.username }));
  const others = count - names.length;
  if (others > 0) names.push(`${others} ${others === 1 ? "other" : "others"}`);
  const before = (i) => (i === names.length - 1 ? " and " : ", ");
  return names.flatMap((part, i) => (i === 0 ? [part] : [before(i), part]));
}

/** An item of the Activity as `{ who, what }`, one sentence together. `who`: a list of usernames as `{ name }` and the words between them. */
export function activityWords(item) {
  if (item.kind === "reaction") return { who: whoReacted(item), what: `reacted to ${yourWorkout(item.workout)}` };
  const text = item.text.length >= TEXT_MAX ? `${item.text}…` : item.text;
  return { who: [{ name: item.user.username }], what: `${item.kind === "reply" ? "replied to you" : "commented"}: "${text}"` };
}
