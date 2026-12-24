// Short display names for cards (docs/ui-conventions.md, "Card text"). The full name stays on the
// exercise page, in the exercise selector, in search and in accessible names.

// Longest first, so "Smith Machine" wins over "Machine".
const EQUIPMENT = ["Smith Machine", "Barbell", "Dumbbell", "Cable", "Machine", "EZ-Bar", "Kettlebell"];
const LEADING_EQUIPMENT = new RegExp(`^(?:${EQUIPMENT.join("|")})\\s+`, "i");

// A trailing " - <variant>" is dropped only when every word of it is one of these.
const GRIP_WORDS = new Set([
  "medium", "wide", "close", "narrow", "reverse", "neutral", "overhand", "underhand",
  "pronated", "supinated", "shoulder", "width", "grip", "stance",
]);

// Catalog names the rule gets wrong: full name (lower case) → short name.
const OVERRIDES = {
  "machine shoulder (military) press": "Shoulder Press",
  "dumbbell bench press with neutral grip": "Bench Press",
  "dumbbell tricep extension -pronated grip": "Tricep Extension",
  "kettlebell figure 8": "Kettlebell Figure 8",
  "kettlebell pass between the legs": "Kettlebell Pass Between The Legs",
};

// Catalog lifts (lower case) whose short name is the exact name of a DIFFERENT catalog lift: a card
// showing only one of them would name the wrong lift, so they keep their full name.
const KEEP_FULL = new Set([
  "barbell hack squat",
  "smith machine leg press",
  "kettlebell hang clean",
  "dumbbell floor press",
  "barbell seated calf raise",
  "cable preacher curl",
  "cable reverse crunch",
  "cable iron cross",
]);

const text = (value) => (typeof value === "string" ? value.trim() : "");
const nameOf = (lift) => text(typeof lift === "string" ? lift : lift?.name);
const isCustom = (lift) => typeof lift !== "string" && Boolean(lift?.is_custom);

function isGripVariant(variant) {
  const words = variant.toLowerCase().split(/[\s-]+/).filter(Boolean);
  return words.length > 0 && words.every((word) => GRIP_WORDS.has(word));
}

// The short form of a catalog name.
function shortenName(name) {
  if (KEEP_FULL.has(name.toLowerCase())) return name;
  const override = OVERRIDES[name.toLowerCase()];
  if (override) return override;

  let short = name;
  const dash = short.lastIndexOf(" - ");
  if (dash > 0 && isGripVariant(short.slice(dash + 3))) short = short.slice(0, dash).trim();
  const rest = short.replace(LEADING_EQUIPMENT, "");
  // The variant after " - " is not part of the lift's own name: "Barbell Squat - Wide Stance" keeps "Barbell".
  const liftWords = rest.split(" - ")[0].split(/\s+/).filter(Boolean);
  return liftWords.length >= 2 ? rest : short;
}

// What a card shows without looking at its neighbours: a custom exercise stays as typed.
const shown = (lift) => (isCustom(lift) ? nameOf(lift) : shortenName(nameOf(lift)));

/**
 * The name a card shows for a lift: "Bench Press" for "Barbell Bench Press - Medium Grip".
 * `lift` is a name or an exercise ({ name, is_custom }); a custom exercise is shown as typed.
 * `among` lists the lifts shown together (names or exercises): a lift keeps its full name when its
 * short name is what another lift of the list shows, or what that lift's name would shorten to
 * (a custom "Barbell Bench Press" beside "Dumbbell Bench Press": both stay full).
 */
export function shortLiftName(lift, { among } = {}) {
  const full = nameOf(lift);
  const short = shown(lift);
  if (short === full) return full;
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const taken = (among || []).some((other) => {
    const otherFull = nameOf(other);
    if (!otherFull || same(otherFull, full)) return false;
    return same(shown(other), short) || same(shortenName(otherFull), short);
  });
  return taken ? full : short;
}

const MUSCLE_WORD = "(?:chest|back|shoulders?|arms?|legs?|core)";
const AUTO_TITLE = new RegExp(`^(${MUSCLE_WORD}(?: and ${MUSCLE_WORD})*|cardio|untitled) workout$`, "i");

/**
 * The title a card shows for a workout. Only auto-generated names change ("Back and Shoulder
 * Workout" → "Back + Shoulder", "Cardio Workout" → "Cardio"); a renamed workout is shown as typed.
 */
export function shortWorkoutTitle(name) {
  const full = text(name);
  const auto = full.match(AUTO_TITLE);
  return auto ? auto[1].replace(/ and /gi, " + ") : full;
}
