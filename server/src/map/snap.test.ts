import { expect, test } from "vitest";
import type { RoadLanelet } from "./lanelet2.ts";
import { lanePosesNear } from "./snap.ts";

const lane = (id: number, from: [number, number], to: [number, number]): RoadLanelet => ({
  id,
  left: [],
  right: [],
  centerline: [
    { x: from[0], y: from[1], z: 5 },
    { x: to[0], y: to[1], z: 5 },
  ],
  speedLimit: 10,
  turn: "straight",
  junction: false,
});

const eastbound = lane(1, [0, 0], [10, 0]);
const westbound = lane(2, [10, 3], [0, 3]);

test("offers each lane within reach, nearest first, facing its direction of travel", () => {
  const poses = lanePosesNear([eastbound, westbound], { x: 4, y: 2.5 }, 5);

  expect(poses.map((p) => p.laneletId)).toEqual([2, 1]);
  expect(poses[0]?.pose).toEqual({ x: 4, y: 3, z: 5, yaw: Math.PI });
  expect(poses[0]?.distance).toBeCloseTo(0.5);
  expect(poses[1]?.pose).toEqual({ x: 4, y: 0, z: 5, yaw: 0 });
});

test("leaves out lanes beyond reach", () => {
  const poses = lanePosesNear([eastbound, westbound], { x: 4, y: 2.5 }, 1);

  expect(poses.map((p) => p.laneletId)).toEqual([2]);
});

test("offers nothing far from every lane", () => {
  expect(lanePosesNear([eastbound, westbound], { x: 4, y: 50 }, 5)).toEqual([]);
});
