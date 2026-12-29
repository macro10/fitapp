import { AREA_GROUPS, allLiftsLabel, areaOfExercise } from "../areaVerdict";

it("knows the six areas", () => {
  expect(AREA_GROUPS).toEqual(["chest", "back", "shoulders", "arms", "legs", "core"]);
});

it("names the row back to the area", () => {
  expect(allLiftsLabel("chest")).toBe("All chest lifts");
});

it("only a strength exercise with a muscle group has an area", () => {
  expect(areaOfExercise({ muscle_group: "chest", category: "strength" })).toBe("chest");
  expect(areaOfExercise({ muscle_group: "legs", category: "cardio" })).toBeNull();
  expect(areaOfExercise({ muscle_group: "", category: "strength" })).toBeNull();
  expect(areaOfExercise({ muscle_group: "neck", category: "strength" })).toBeNull();
  expect(areaOfExercise(null)).toBeNull();
});
