import { expect, test } from "vitest";
import type { TrafficLight } from "../map/trafficLights.ts";
import { Signals } from "./signals.ts";

const light = (id: number, x: number, headingDegrees: number): TrafficLight => ({
  id,
  stopLine: [],
  lamp: { x, y: 0, z: 0 },
  laneletIds: [],
  heading: (headingDegrees * Math.PI) / 180,
});

const timing = { green: 10, amber: 3, allRed: 2 };
const crossroads = [light(1, 0, 0), light(2, 10, 180), light(3, 5, 90), light(4, 5, -90)];

const colorsAt = (signals: Signals, seconds: number) =>
  Object.fromEntries(signals.at(seconds * 1000).map((signal) => [signal.id, signal.color]));

test("opposing approaches are green together while the cross street is red", () => {
  const signals = new Signals(crossroads, timing);

  expect(colorsAt(signals, 0)).toEqual({ 1: "green", 2: "green", 3: "red", 4: "red" });
});

test("a phase goes green, amber, then all red before the next phase starts", () => {
  const signals = new Signals(crossroads, timing);

  expect(colorsAt(signals, 9)[1]).toBe("green");
  expect(colorsAt(signals, 11)[1]).toBe("amber");
  expect(colorsAt(signals, 14)).toEqual({ 1: "red", 2: "red", 3: "red", 4: "red" });
  expect(colorsAt(signals, 15)).toEqual({ 1: "red", 2: "red", 3: "green", 4: "green" });
  expect(colorsAt(signals, 30)[1]).toBe("green");
});

test("no two crossing approaches are ever green or amber together", () => {
  const signals = new Signals(crossroads, timing);

  for (let second = 0; second < 60; second++) {
    const colors = colorsAt(signals, second);
    const open = (id: number) => colors[id] !== "red";
    expect(open(1) && open(3)).toBe(false);
  }
});

test("distant junctions run their own cycles, out of step", () => {
  const signals = new Signals(
    [light(1, 0, 0), light(2, 0, 90), light(3, 500, 0), light(4, 500, 90)],
    timing,
  );

  const colors = colorsAt(signals, 9);

  expect(colors[1]).toBe("green");
  expect(colors[3]).not.toBe("green");
});

test("switched off, no light shows anything", () => {
  const signals = new Signals(crossroads, timing);
  signals.enabled = false;

  expect(signals.at(0)).toEqual([]);
});
