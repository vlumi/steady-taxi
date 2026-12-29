import { expect, test } from "vitest";
import type { RoadLanelet } from "../map/lanelet2.ts";
import { kerbsideLanes, laneHeadingAt, randomSpot, randomSpotAwayFrom } from "./spots.ts";

const lane = (
  id: number,
  x: number,
  length: number,
  turn: RoadLanelet["turn"] = "straight",
): RoadLanelet => ({
  id,
  left: [],
  right: [],
  centerline: [
    { x, y: 0, z: 0 },
    { x: x + length, y: 0, z: 0 },
  ],
  speedLimit: 10,
  turn,
  junction: turn !== "straight",
});

const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

test("passengers wait beside long lanes that are not in a junction", () => {
  const lanes = [lane(1, 0, 100), lane(2, 0, 10), lane(3, 0, 100, "left")];

  expect(kerbsideLanes(lanes).map((l) => l.id)).toEqual([1]);
});

test("a spot keeps clear of the lane's ends", () => {
  const lanes = [lane(1, 0, 100)];

  expect(randomSpot(lanes, () => 0)).toEqual({ x: 25, y: 0 });
  expect(randomSpot(lanes, () => 0.999).x).toBeLessThan(75);
});

test("a spot away from another is retried until it is far enough", () => {
  const lanes = [lane(1, 0, 100), lane(2, 1000, 100)];
  // First try lands on lane 1 beside the origin spot; the second on lane 2.
  const random = sequence(0, 0, 0.5, 0);

  const spot = randomSpotAwayFrom(lanes, { x: 25, y: 0 }, 500, random);

  expect(spot).toEqual({ x: 1025, y: 0 });
});

test("a spot's heading is the way its lane runs", () => {
  const westward: RoadLanelet = {
    ...lane(2, 0, 100),
    centerline: [
      { x: 100, y: 3, z: 0 },
      { x: 0, y: 3, z: 0 },
    ],
  };
  const lanes = [lane(1, 0, 100), westward];

  expect(laneHeadingAt(lanes, { x: 40, y: 0 })).toBe(0);
  expect(laneHeadingAt(lanes, { x: 40, y: 3 })).toBe(Math.PI);
});
