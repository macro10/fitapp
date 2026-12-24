import { shortLiftName, shortWorkoutTitle } from "../shortNames";

describe("shortLiftName", () => {
  it("drops a leading equipment word and a trailing grip", () => {
    expect(shortLiftName("Barbell Bench Press - Medium Grip")).toBe("Bench Press");
    expect(shortLiftName("Dumbbell Bench Press")).toBe("Bench Press");
    expect(shortLiftName("Smith Machine Bench Press")).toBe("Bench Press");
    expect(shortLiftName("Cable Seated Crunch")).toBe("Seated Crunch");
    expect(shortLiftName("Kettlebell Turkish Get-Up")).toBe("Turkish Get-Up");
  });

  it("keeps the equipment word when one word would be left", () => {
    expect(shortLiftName("Barbell Squat")).toBe("Barbell Squat");
    expect(shortLiftName("EZ-Bar Curl")).toBe("EZ-Bar Curl");
    expect(shortLiftName("Machine Triceps Extension")).toBe("Triceps Extension");
  });

  it("keeps a trailing part that is not a grip, width or stance", () => {
    expect(shortLiftName("Dips - Chest Version")).toBe("Dips - Chest Version");
    expect(shortLiftName("Squats - With Bands")).toBe("Squats - With Bands");
    expect(shortLiftName("Push Press - Behind the Neck")).toBe("Push Press - Behind the Neck");
    expect(shortLiftName("Barbell Ab Rollout - On Knees")).toBe("Ab Rollout - On Knees");
  });

  it("drops grip, width and stance variants", () => {
    expect(shortLiftName("Pulldown - Wide Grip")).toBe("Pulldown");
    expect(shortLiftName("Leg Press - Narrow Stance")).toBe("Leg Press");
    expect(shortLiftName("Chin-Up - Underhand")).toBe("Chin-Up");
  });

  it("uses the override for catalog names the rule gets wrong", () => {
    expect(shortLiftName("Machine Shoulder (Military) Press")).toBe("Shoulder Press");
    expect(shortLiftName("Dumbbell Tricep Extension -Pronated Grip")).toBe("Tricep Extension");
    expect(shortLiftName("Kettlebell Figure 8")).toBe("Kettlebell Figure 8");
    expect(shortLiftName("Dumbbell Bench Press with Neutral Grip", { among: ["Dumbbell Bench Press"] }))
      .toBe("Dumbbell Bench Press with Neutral Grip");
  });

  it("leaves equipment in the middle of a name alone", () => {
    expect(shortLiftName("Incline Dumbbell Flyes")).toBe("Incline Dumbbell Flyes");
    expect(shortLiftName("Bench Press")).toBe("Bench Press");
  });

  it("keeps the equipment word, without the grip, for lifts that would shorten to the same name in one list", () => {
    const among = ["Barbell Bench Press - Medium Grip", "Dumbbell Bench Press", "Barbell Deadlift"];
    expect(shortLiftName(among[0], { among })).toBe("Barbell Bench Press");
    expect(shortLiftName(among[1], { among })).toBe("Dumbbell Bench Press");
    expect(shortLiftName("Cable Seated Crunch", { among: [...among, "Cable Seated Crunch"] })).toBe("Seated Crunch");
    expect(shortLiftName({ name: among[0] }, { among: among.map((name) => ({ name })) })).toBe("Barbell Bench Press");
  });

  it("keeps full names when the names without their grip are still the same", () => {
    const grips = ["Barbell Bench Press - Medium Grip", "Barbell Bench Press - Wide Grip"];
    expect(shortLiftName(grips[0], { among: grips })).toBe(grips[0]);
    expect(shortLiftName(grips[1], { among: grips })).toBe(grips[1]);
    // The name without its grip is what another shown lift is called.
    const exact = ["Barbell Bench Press - Medium Grip", "Dumbbell Bench Press", { name: "Barbell Bench Press", is_custom: true }];
    expect(shortLiftName(exact[0], { among: exact })).toBe("Barbell Bench Press - Medium Grip");
    const custom = ["Barbell Bench Press - Medium Grip", "Dumbbell Bench Press", { name: "barbell bench press - close grip", is_custom: true }];
    expect(shortLiftName(custom[0], { among: custom })).toBe("Barbell Bench Press - Medium Grip");
  });

  it("does not count the lift itself as a collision", () => {
    const among = ["Dumbbell Bench Press", "Dumbbell Bench Press", "Barbell Squat"];
    expect(shortLiftName("Dumbbell Bench Press", { among })).toBe("Bench Press");
  });

  it("counts a lift already called by the short name as a collision", () => {
    const among = [{ name: "Bench Press", is_custom: true }, { name: "Dumbbell Bench Press" }];
    expect(shortLiftName(among[1], { among })).toBe("Dumbbell Bench Press");
  });

  it("shows a custom exercise as typed", () => {
    expect(shortLiftName({ name: "Barbell Bench Press - Medium Grip", is_custom: true })).toBe("Barbell Bench Press - Medium Grip");
    expect(shortLiftName({ name: "Dumbbell Bench Press", is_custom: false })).toBe("Bench Press");
  });

  it("never shortens a lift to the exact name of a different catalog lift", () => {
    // Each of these would lose its equipment word and read as the catalog lift of that name.
    const catalog = [
      "Barbell Hack Squat", "Hack Squat",
      "Smith Machine Leg Press", "Leg Press",
      "Kettlebell Hang Clean", "Hang Clean",
      "Dumbbell Floor Press", "Floor Press",
      "Barbell Seated Calf Raise", "Seated Calf Raise",
      "Cable Preacher Curl", "Preacher Curl",
      "Cable Reverse Crunch", "Reverse Crunch",
      "Cable Iron Cross", "Iron Cross",
    ];
    catalog.forEach((name) => {
      expect(shortLiftName(name)).toBe(name);
      expect(shortLiftName(name.toLowerCase())).toBe(name.toLowerCase());
      expect(shortLiftName(name, { among: catalog })).toBe(name);
    });
    const shown = catalog.map((name) => shortLiftName(name));
    expect(new Set(shown).size).toBe(catalog.length);
  });

  it("keeps both full names when a custom lift's name would shorten to the same name", () => {
    const among = [{ name: "Barbell Bench Press", is_custom: true }, { name: "Dumbbell Bench Press" }];
    expect(shortLiftName(among[0], { among })).toBe("Barbell Bench Press");
    expect(shortLiftName(among[1], { among })).toBe("Dumbbell Bench Press");
    expect(shortLiftName({ name: "Dumbbell Bench Press" }, { among: [{ name: "My press", is_custom: true }] })).toBe("Bench Press");
  });

  it("never throws on input that is not a string", () => {
    expect(shortLiftName(42)).toBe("");
    expect(shortLiftName({ name: 42 })).toBe("");
    expect(shortLiftName("Dumbbell Bench Press", { among: [42, { name: 7 }, null] })).toBe("Bench Press");
  });

  it("answers an empty string for empty or missing input", () => {
    expect(shortLiftName("")).toBe("");
    expect(shortLiftName(null)).toBe("");
    expect(shortLiftName(undefined)).toBe("");
    expect(shortLiftName({})).toBe("");
    expect(shortLiftName("Dumbbell Bench Press", { among: null })).toBe("Bench Press");
  });
});

describe("shortWorkoutTitle", () => {
  it("shortens auto-generated names", () => {
    expect(shortWorkoutTitle("Chest Workout")).toBe("Chest");
    expect(shortWorkoutTitle("Back and Shoulder Workout")).toBe("Back + Shoulder");
    expect(shortWorkoutTitle("Leg and Core Workout")).toBe("Leg + Core");
    expect(shortWorkoutTitle("Chest and Back and Arm Workout")).toBe("Chest + Back + Arm");
    expect(shortWorkoutTitle("Back and Shoulders Workout")).toBe("Back + Shoulders");
  });

  it("shortens the cardio and untitled names", () => {
    expect(shortWorkoutTitle("Cardio Workout")).toBe("Cardio");
    expect(shortWorkoutTitle("Untitled Workout")).toBe("Untitled");
  });

  it("shows a renamed workout as typed", () => {
    expect(shortWorkoutTitle("Morning Workout")).toBe("Morning Workout");
    expect(shortWorkoutTitle("Push day")).toBe("Push day");
    expect(shortWorkoutTitle("Rock and Roll Workout")).toBe("Rock and Roll Workout");
    expect(shortWorkoutTitle("Chest and Cardio Workout")).toBe("Chest and Cardio Workout");
    expect(shortWorkoutTitle("Workout")).toBe("Workout");
    expect(shortWorkoutTitle("Chest and Back")).toBe("Chest and Back");
  });

  it("answers an empty string for missing input", () => {
    expect(shortWorkoutTitle("")).toBe("");
    expect(shortWorkoutTitle(null)).toBe("");
    expect(shortWorkoutTitle(undefined)).toBe("");
  });

  it("answers an empty string for input that is not a string", () => {
    expect(shortWorkoutTitle(42)).toBe("");
    expect(shortWorkoutTitle({})).toBe("");
  });
});
