import { act, renderHook } from "@testing-library/react";
import { clearFormMemory, useFormMemory } from "./useFormMemory";

const open = (key, start = { name: "", reps: 1 }) => renderHook(() => useFormMemory(key, start));
const values = (form) => form.result.current[0];
const change = (form, patch) => act(() => form.result.current[1](patch));

test("typed values come back on reopening, for that form only", () => {
  const form = open("a");
  change(form, { name: "Zercher" });
  change(form, { reps: 5 });
  form.unmount();
  expect(values(open("a"))).toEqual({ name: "Zercher", reps: 5 });
  expect(values(open("b"))).toEqual({ name: "", reps: 1 });
});

test("untouched fields follow the saved item", () => {
  const form = open("a");
  change(form, { reps: 5 });
  form.unmount();
  expect(values(open("a", { name: "Renamed", reps: 1 }))).toEqual({ name: "Renamed", reps: 5 });
});

test("forget and logout clear it", () => {
  const form = open("a");
  change(form, { name: "Zercher" });
  act(() => form.result.current[2].forget());
  act(() => form.result.current[2].restart());
  expect(values(form).name).toBe("");
  change(form, { name: "Again" });
  clearFormMemory();
  expect(values(open("a")).name).toBe("");
});
