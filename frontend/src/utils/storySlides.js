// A person's story as slides: per workout its record, if it has one, then what it trained.
import { gainText, headlineText, recordLabel, trainedText } from "./feed";
import { cardioOnlyText, gainWords, splitValue } from "./feedPost";
import { shortLiftName } from "./shortNames";

const GROUP = "(?:Chest|Back|Shoulders|Arms|Legs|Core)";
const GROUPS_NAME = new RegExp(`^(${GROUP}(?:(?:, | and )${GROUP})*) Workout$`);
const SINGULAR = { Shoulders: "Shoulder", Arms: "Arm", Legs: "Leg" };

/** "Chest Workout" → "Chest day", "Back and Legs Workout" → "Back and Leg day"; "Cardio Workout" → "Cardio"; a name of one's own stays. */
export function dayTitle(name) {
  const full = (name || "").trim();
  const groups = full.match(GROUPS_NAME)?.[1];
  if (groups) return `${groups.replace(/\w+$/, (last) => SINGULAR[last] ?? last)} day`;
  if (full === "Cardio Workout") return "Cardio";
  return !full || full === "Untitled Workout" ? "Workout" : full;
}

function recordSlide(item, unit) {
  const { headline } = item;
  const { value, what } = headlineText(headline, unit); // '' when it is hidden from the viewer: then no number at all
  const { big, rest } = splitValue(value);
  const lift = shortLiftName({ name: headline.exercise_name, is_custom: headline.is_custom });
  return {
    key: `${item.workout_id}-record`, kind: "record", item, big, rest, lift,
    note: gainWords(gainText(headline, unit)) || what,
    spoken: recordLabel(headline, unit),
  };
}

function trainedSlide(item) {
  const sets = item.total_sets > 0 ? `${item.total_sets} ${item.total_sets === 1 ? "set" : "sets"}` : "";
  const cardio = sets ? "" : cardioOnlyText(item);
  const { big, rest } = splitValue(cardio);
  const title = dayTitle(item.name);
  const trained = trainedText(item.muscles);
  return {
    key: `${item.workout_id}-trained`, kind: "trained", item, big, rest, title, sets, trained,
    spoken: [title, sets || cardio, trained].filter(Boolean).join(", "),
  };
}

/** `items`: oldest first, as getStories gives them. Every slide has its `item` and what a screen reader says (`spoken`). */
export const storySlides = (items, unit) =>
  items.flatMap((item) => [...(item.headline ? [recordSlide(item, unit)] : []), trainedSlide(item)]);
