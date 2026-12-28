import { expect, test } from "vitest";
import { laneGraphOf, roundTripLanes } from "./graph.ts";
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

const approach = lane(1, [0, 0], [10, 0]);
const ahead = lane(2, [10, 0], [20, 0]);
const turning = lane(3, [10, 0.5], [10, 10]);
const stray = lane(4, [50, 50], [60, 50]);

test("a lane leads into every lane that starts where it ends", () => {
  const graph = laneGraphOf([approach, ahead, turning, stray]);

  expect(graph.successors.get(1)).toEqual([ahead, turning]);
  expect(graph.successors.get(2)).toEqual([]);
});

test("traffic enters by lanes that nothing leads into and that lead somewhere", () => {
  const graph = laneGraphOf([approach, ahead, turning, stray]);

  expect(graph.entrances).toEqual([approach]);
});

test("lane lengths are measured once", () => {
  expect(laneGraphOf([approach]).lengths.get(1)).toBe(10);
});

test("the round-trip lanes leave out ways in, ways out and anything cut off", () => {
  const wayIn = lane(5, [-10, 0], [0, 0]);
  const loop = [
    lane(6, [0, 0], [10, 0]),
    lane(7, [10, 0], [10, 10]),
    lane(8, [10, 10], [0, 10]),
    lane(9, [0, 10], [0, 0]),
  ];
  const wayOut = lane(10, [10, 10], [20, 20]);

  const lanes = roundTripLanes(laneGraphOf([wayIn, ...loop, wayOut, stray]));

  expect(lanes).toEqual(loop);
});
