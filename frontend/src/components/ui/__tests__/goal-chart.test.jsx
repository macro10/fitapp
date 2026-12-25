import { nowLabelPlace } from "../goal-chart";

// y in % of the plot grows downward: a smaller y is a higher point
describe("nowLabelPlace", () => {
  it("writes the label under and right of a point on the left half, where no line runs", () => {
    expect(nowLabelPlace({ lastX: 30, lastY: 40, goalY: 20, prevY: 60 })).toEqual({ under: true, anchor: "start" });
    expect(nowLabelPlace({ lastX: 3, lastY: 70, goalY: 20, prevY: null })).toEqual({ under: true, anchor: "start" });
  });

  it("goes over a rising line on the right half when the goal line leaves the room", () => {
    expect(nowLabelPlace({ lastX: 80, lastY: 55, goalY: 20, prevY: 70 })).toEqual({ under: false, anchor: "end" });
  });

  it("stays under and right of the point when the goal line is close above a rising line", () => {
    expect(nowLabelPlace({ lastX: 57, lastY: 32, goalY: 20, prevY: 70 })).toEqual({ under: true, anchor: "start" });
  });

  it("goes under and left of a level or falling line that ends on the right", () => {
    expect(nowLabelPlace({ lastX: 97, lastY: 68, goalY: 20, prevY: 68 })).toEqual({ under: true, anchor: "end" });
    expect(nowLabelPlace({ lastX: 97, lastY: 70, goalY: 20, prevY: 40 })).toEqual({ under: true, anchor: "end" });
  });
});
