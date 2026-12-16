// Gender: only picks which body figure the user sees; private to them.
export const GENDERS = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
];

/** 'female' | 'male', or null for anything else (not chosen yet). */
export const normalizeGender = (value) => (GENDERS.some((g) => g.value === value) ? value : null);
