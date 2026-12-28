import type { CarState } from "@steady-taxi/protocol";
import { expect, test } from "vitest";
import type { RoadLanelet } from "../map/lanelet2.ts";
import { parked } from "./carStates.ts";
import { estimateArrival } from "./eta.ts";

const lane = (id: number, length: number, overrides: Partial<RoadLanelet> = {}): RoadLanelet => ({
  id,
  left: [],
  right: [],
  centerline: [
    { x: 0, y: 0, z: 0 },
    { x: length, y: 0, z: 0 },
  ],
  speedLimit: 10,
  turn: "straight",
  junction: false,
  ...overrides,
});

const lanelets = new Map(
  [lane(1, 100), lane(2, 16, { turn: "left" }), lane(3, 100, { speedLimit: 5 })].map((l) => [
    l.id,
    l,
  ]),
);

const driving = (distance: number): CarState => ({
  ...parked,
  routing: "set",
  motion: "moving",
  routeLanelets: [1, 2, 3],
  remaining: { distance, time: 0 },
});

const PULLING_UP = 4;
const SHARE_OF_LIMIT = 0.85;

test("the remaining distance is driven at each lane's limit, from the goal backwards", () => {
  const eta = estimateArrival(driving(50), lanelets);

  expect(eta).toEqual({ distance: 50, seconds: 50 / (5 * SHARE_OF_LIMIT) + PULLING_UP });
});

test("turns are taken slowly whatever the limit", () => {
  const eta = estimateArrival(driving(116), lanelets);

  expect(eta?.seconds).toBeCloseTo(100 / (5 * SHARE_OF_LIMIT) + 16 / 3.2 + PULLING_UP);
});

test("a standing taxi needs time to set off", () => {
  const moving = estimateArrival(driving(50), lanelets);
  const standing = estimateArrival({ ...driving(50), motion: "stopped" }, lanelets);

  expect(standing!.seconds - moving!.seconds).toBe(3);
});

test("there is no estimate without a route", () => {
  expect(estimateArrival(parked, lanelets)).toBeNull();
  expect(estimateArrival({ ...driving(50), routing: "arrived" }, lanelets)).toBeNull();
});
