import { expect, test } from "vitest";
import type { Crosswalk } from "./crosswalks.ts";
import type { RoadLanelet } from "./lanelet2.ts";
import { lightsOver } from "./lightsOver.ts";
import type { TrafficLight } from "./trafficLights.ts";

const flat = (x: number, y: number) => ({ x, y, z: 0 });
const lane = (id: number, from: [number, number], to: [number, number]): RoadLanelet => ({
  id,
  left: [],
  right: [],
  centerline: [flat(...from), flat(...to)],
  speedLimit: 10,
  turn: "straight",
  junction: true,
});
const light = (id: number, laneletIds: number[]): TrafficLight => ({
  id,
  stopLine: [],
  lamp: flat(0, 0),
  laneletIds,
  heading: 0,
});

// A crossing over the west arm of a junction. Lane 1 drives in over it, eastwards; lane 2
// drives out over it, having come from the north under another light.
const crossing: Crosswalk = {
  id: 1,
  left: [flat(-1, -4), flat(-1, 4)],
  right: [flat(1, -4), flat(1, 4)],
  centerline: [flat(0, -4), flat(0, 4)],
};
const lanes = [lane(1, [-2, -2], [20, -2]), lane(2, [10, 20], [0, 2])];

test("a crossing is held by the lights of the lanes that start at it", () => {
  expect(lightsOver(crossing, [light(10, [1]), light(11, [2])], lanes)).toEqual([10]);
});

test("a crossing no lit lane starts at is held by no light", () => {
  expect(lightsOver(crossing, [light(11, [2])], lanes)).toEqual([]);
});
