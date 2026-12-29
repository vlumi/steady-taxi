import { expect, test } from "vitest";
import type { RoadLanelet } from "../map/lanelet2.ts";
import { junctionConflicts } from "./junctionConflicts.ts";

const lane = (
  id: number,
  from: [number, number],
  to: [number, number],
  junction = true,
): RoadLanelet => ({
  id,
  left: [],
  right: [],
  centerline: [
    { x: from[0], y: from[1], z: 0 },
    { x: to[0], y: to[1], z: 0 },
  ],
  speedLimit: 10,
  turn: "straight",
  junction,
});

// A crossroads: from the west straight on (1) or turning north (2), from the south
// straight on (3), from the east turning north (4), a road lane leading up to it (5),
// and a second stretch of junction (6) that lane 3 leads into, doubling back over it.
const lanes = [
  lane(1, [0, 0], [20, 0]),
  lane(2, [0, 0], [12, 8]),
  lane(3, [10, -10], [10, 10]),
  lane(4, [20, 3], [12, 8]),
  lane(5, [-50, 0], [0, 0], false),
  {
    ...lane(6, [10, 10], [11, 12]),
    centerline: [
      { x: 10, y: 10, z: 0 },
      { x: 11, y: 12, z: 0 },
      { x: 9.8, y: 9, z: 0 },
    ],
  },
];
const conflicts = junctionConflicts(lanes);

test("lanes that cross one another conflict", () => {
  expect(conflicts.get(1)).toEqual(new Set([3]));
  expect(conflicts.get(3)).toEqual(new Set([1, 2]));
});

test("lanes that run into the same way out conflict, unless they came in together", () => {
  expect(conflicts.get(2)).toEqual(new Set([3, 4]));
  expect(conflicts.get(4)).toEqual(new Set([2]));
});

test("a lane that leads into another does not conflict with it", () => {
  expect(conflicts.get(6)?.has(3)).toBe(false);
  expect(conflicts.get(3)?.has(6)).toBe(false);
});

test("only lanes through a junction have conflicts", () => {
  expect(conflicts.has(5)).toBe(false);
});
