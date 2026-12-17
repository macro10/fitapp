import { useRef, useState } from "react";

// What was typed into a form that closed without saving, by form. Memory only: gone with the app.
const memory = new Map();

/** On logout: the next user must not see it. */
export function clearFormMemory() {
  memory.clear();
}

/**
 * Form values that survive an accidental back or close. `key` names the form and the item it is
 * about; `start` gives the values of an untouched form. Returns [values, change, { restart, forget }]:
 * `change({ field: value })`, `restart()` when a form that stays mounted opens, `forget()` once saved.
 */
export function useFormMemory(key, start) {
  const load = () => ({ ...start, ...memory.get(key) });
  const [values, setValues] = useState(load);
  const latest = useRef(values);
  const show = (next) => {
    latest.current = next;
    setValues(next);
  };
  const change = (patch) => {
    show({ ...latest.current, ...patch });
    memory.set(key, { ...memory.get(key), ...patch });
  };
  return [values, change, { restart: () => show(load()), forget: () => memory.delete(key) }];
}
