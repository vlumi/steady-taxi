import { expect, test } from "vitest";
import type { Crosswalk } from "../map/crosswalks.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import type { TrafficLight } from "../map/trafficLights.ts";
import { crossingOnRed, lightsOver } from "./crossingLights.ts";
import { Signals } from "./signals.ts";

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
const light = (id: number, x: number, headingDegrees: number, laneletIds: number[]) => ({
  id,
  stopLine: [],
  lamp: flat(x, 0),
  laneletIds,
  heading: (headingDegrees * Math.PI) / 180,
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
const lights: TrafficLight[] = [light(10, 0, 0, [1]), light(11, 5, -90, [2])];
const timing = { minGreen: 4, green: 10, maxGreen: 25, amber: 3, allRed: 2 };

test("a crossing is held by the lights of the lanes that start at it", () => {
  expect(lightsOver(crossing, lights, lanes)).toEqual([10]);
});

test("pedestrians wait while the traffic driving in has green, and cross once it is red", () => {
  const signals = new Signals(lights, timing);
  const mayCross = crossingOnRed([crossing], lights, lanes, signals);

  signals.advance(0);
  expect(mayCross(crossing)).toBe(false);
  signals.advance(15_000);
  expect(mayCross(crossing)).toBe(true);
});

test("they do not set out when the red will not last them across", () => {
  const signals = new Signals(lights, timing);
  const mayCross = crossingOnRed([crossing], lights, lanes, signals);
  signals.advance(0);

  signals.advance(22_000);

  expect(signals.shown.find((shown) => shown.id === 10)?.color).toBe("red");
  expect(mayCross(crossing)).toBe(false);
});

test("a crossing without lights, or with the lights off, is crossed at any time", () => {
  const signals = new Signals(lights, timing);
  signals.advance(0);

  expect(crossingOnRed([crossing], [], lanes, signals)(crossing)).toBe(true);
  signals.enabled = false;
  expect(crossingOnRed([crossing], lights, lanes, signals)(crossing)).toBe(true);
});
