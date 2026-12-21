import { parentOf } from "./navParents";

describe("parentOf: a logger step goes back to its own workout", () => {
  test("the exercise screen's parent is its workout", () => {
    expect(parentOf("/log/x/exercise/3")).toBe("/log/x");
  });
  test("the selector in a workout goes back to that workout, its id kept as written", () => {
    expect(parentOf("/log/a%20b/add")).toBe("/log/a%20b");
  });
  test("the workout itself goes Home", () => {
    expect(parentOf("/log/x")).toBe("/");
  });
  test("the other rows still give their fixed parent", () => {
    expect(parentOf("/friends/workouts/7")).toBe("/friends");
    expect(parentOf("/workouts/7/summary")).toBe("/");
    expect(parentOf("/")).toBeNull();
  });
});
