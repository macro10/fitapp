// What the How to of an exercise shows. Everything is plain text; pictures come from one host only.
const PICTURE_HOST = "raw.githubusercontent.com"; // free-exercise-db, see migration 0006
export const NOTE_MAX = 500;

const isPicture = (url) => {
  try {
    const { protocol, host } = new URL(url);
    return protocol === "https:" && host === PICTURE_HOST;
  } catch {
    return false;
  }
};

const texts = (list) => (Array.isArray(list) ? list : [])
  .filter((item) => typeof item === "string" && item.trim())
  .map((item) => item.trim());

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** Up to two: [{ url, label }], the start and the end of the movement. */
export const howToPictures = (exercise) =>
  texts(exercise?.images).slice(0, 2)
    .map((url, i) => ({ url, label: i === 0 ? "Start" : "End" }))
    .filter(({ url }) => isPicture(url));

export const howToSteps = (exercise) => texts(exercise?.instructions);

/** [{ label, value }] for what is known of muscles and equipment. */
export const howToFacts = (exercise) => [
  { label: "Main muscles", value: capitalize(texts(exercise?.primaryMuscles).join(", ")) },
  { label: "Also works", value: capitalize(texts(exercise?.secondaryMuscles).join(", ")) },
  { label: "Equipment", value: capitalize(exercise?.equipment || "") },
].filter(({ value }) => value);
