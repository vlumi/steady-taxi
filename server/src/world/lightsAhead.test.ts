import type { CarState } from "@steady-taxi/protocol";
import { expect, test } from "vitest";
import { parked } from "../car/carStates.ts";
import { laneGraphOf } from "../map/graph.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import type { TrafficLight } from "../map/trafficLights.ts";
import { lightsAheadOn } from "./lightsAhead.ts";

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

const light = (id: number, laneletIds: number[]): TrafficLight => ({
  id,
  stopLine: [],
  lamp: { x: 0, y: 0, z: 0 },
  laneletIds,
  heading: 0,
});

// A road east to a junction, where one lane goes on and another turns north; each has its light.
const graph = laneGraphOf([
  lane(1, [0, 0], [200, 0]),
  lane(2, [200, 0], [220, 0]),
  lane(3, [200, 0.5], [200, 20]),
  lane(4, [220, 0], [300, 0]),
]);
const lightsAhead = lightsAheadOn(graph, [light(10, [2]), light(11, [3])], 100);

const drivingAt = (x: number, routeLanelets = [1, 2, 4]): CarState => ({
  ...parked,
  pose: { x, y: 0, z: 0, yaw: 0 },
  routing: "set",
  operationMode: "autonomous",
  routeLanelets,
});

test("a taxi within reach of a light on its route wants it", () => {
  expect(lightsAhead(drivingAt(150))).toEqual([10]);
});

test("a light further off than the reach is not wanted yet", () => {
  expect(lightsAhead(drivingAt(50))).toEqual([]);
});

test("the light for a turn the route does not take is not wanted", () => {
  expect(lightsAhead(drivingAt(150, [1, 3]))).toEqual([11]);
});

test("a taxi past the stop line no longer wants its light", () => {
  expect(lightsAhead(drivingAt(210))).toEqual([]);
});

test("a taxi that is not driving a route wants nothing", () => {
  expect(lightsAhead({ ...drivingAt(150), operationMode: "stop" })).toEqual([]);
  expect(lightsAhead({ ...drivingAt(150), routing: "arrived" })).toEqual([]);
  expect(lightsAhead({ ...drivingAt(150), pose: null })).toEqual([]);
});
