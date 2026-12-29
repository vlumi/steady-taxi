import { expect, test } from "vitest";
import { drivingDistance } from "./drivingDistance.ts";
import { laneGraphOf } from "./graph.ts";
import type { RoadLanelet } from "./lanelet2.ts";

const lane = (id: number, from: [number, number], to: [number, number]): RoadLanelet => ({
  id,
  left: [],
  right: [],
  centerline: [
    { x: from[0], y: from[1], z: 0 },
    { x: to[0], y: to[1], z: 0 },
  ],
  speedLimit: 10,
  turn: "straight",
  junction: false,
});

// A block driven anticlockwise, with a lane along its south side going the other way too.
const south = lane(1, [0, 0], [100, 0]);
const east = lane(2, [100, 0], [100, 50]);
const north = lane(3, [100, 50], [0, 50]);
const west = lane(4, [0, 50], [0, 0]);
const oncoming = lane(5, [100, -3], [0, -3]);
const block = laneGraphOf([south, east, north, west, oncoming]);

test("a place further along the same lane is that far away", () => {
  expect(drivingDistance(block, { x: 20, y: 0 }, { x: 70, y: 0 })).toBe(50);
});

test("the way follows the lanes round to another lane", () => {
  expect(drivingDistance(block, { x: 20, y: 0 }, { x: 60, y: 50 })).toBe(80 + 50 + 40);
});

test("a place behind on the same lane is a trip round the block", () => {
  expect(drivingDistance(block, { x: 70, y: 0 }, { x: 20, y: 0 })).toBe(30 + 50 + 100 + 50 + 20);
});

test("a heading picks the lane that runs that way", () => {
  const between = { x: 50, y: -1.6 };

  expect(drivingDistance(block, { ...between, yaw: 0 }, { x: 70, y: 0 })).toBe(20);
  expect(drivingDistance(block, { ...between, yaw: Math.PI }, { x: 20, y: -3 })).toBe(30);
});

test("there is no way to a lane that nothing leads into", () => {
  expect(drivingDistance(block, { x: 20, y: 0 }, { x: 50, y: -3 })).toBe(Infinity);
});
