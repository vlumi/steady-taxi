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

const timing = { minGreen: 4, green: 10, maxGreen: 25, amber: 3, allRed: 2 };
const crossroads = [light(1, 0, 0), light(2, 10, 180), light(3, 5, 90), light(4, 5, -90)];

const colorsAt = (signals: Signals, seconds: number, wanted: number[] = []) =>
  Object.fromEntries(
    signals.advance(seconds * 1000, wanted).map((signal) => [signal.id, signal.color]),
  );

test("opposing approaches are green together while the cross street is red", () => {
  const signals = new Signals(crossroads, timing);

  expect(colorsAt(signals, 0)).toEqual({ 1: "green", 2: "green", 3: "red", 4: "red" });
});

test("a phase goes green, amber, then all red before the next phase starts", () => {
  const signals = new Signals(crossroads, timing);
  colorsAt(signals, 0);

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
  colorsAt(signals, 0);

  const colors = colorsAt(signals, 9);

  expect(colors[1]).toBe("green");
  expect(colors[3]).not.toBe("green");
});

test("switched off, no light shows anything", () => {
  const signals = new Signals(crossroads, timing);
  signals.enabled = false;

  expect(signals.advance(0)).toEqual([]);
  expect(signals.shown).toEqual([]);
});

test("the lights last shown are kept for whoever asks between advances", () => {
  const signals = new Signals(crossroads, timing);

  const shown = signals.advance(0);

  expect(signals.shown).toBe(shown);
});

test("a red light a taxi wants turns green after the least green for the others", () => {
  const signals = new Signals(crossroads, timing);
  colorsAt(signals, 0);

  expect(colorsAt(signals, 3, [3])[1]).toBe("green");
  expect(colorsAt(signals, 4, [3])[1]).toBe("amber");
  expect(colorsAt(signals, 9, [3])).toEqual({ 1: "red", 2: "red", 3: "green", 4: "green" });
});

test("a green cut short for a taxi still shows its amber in full", () => {
  const signals = new Signals(crossroads, timing);
  colorsAt(signals, 0);
  colorsAt(signals, 8);

  expect(colorsAt(signals, 8.2, [3])[1]).toBe("amber");
  expect(colorsAt(signals, 10.8, [3])[1]).toBe("amber");
  expect(colorsAt(signals, 11.2, [3])[1]).toBe("red");
});

test("a green light a taxi wants is held, but not for ever", () => {
  const signals = new Signals(crossroads, timing);
  colorsAt(signals, 0);

  expect(colorsAt(signals, 24, [1])[1]).toBe("green");
  expect(colorsAt(signals, 25, [1])[1]).toBe("amber");
});

test("taxis wanting both streets leave the cycle as it is", () => {
  const signals = new Signals(crossroads, timing);
  colorsAt(signals, 0);

  expect(colorsAt(signals, 9, [1, 3])[1]).toBe("green");
  expect(colorsAt(signals, 10, [1, 3])[1]).toBe("amber");
});

test("a red light is sure to stay red while the other street has its least green and clears", () => {
  const signals = new Signals(crossroads, timing);
  colorsAt(signals, 0);

  expect(signals.sureRedFor(3)).toBe(4 + 3 + 2);
  expect(signals.sureRedFor(1)).toBe(0);
  colorsAt(signals, 6);
  expect(signals.sureRedFor(3)).toBe(3 + 2);
  colorsAt(signals, 12);
  expect(signals.sureRedFor(3)).toBe(3);
  expect(signals.longestSureRed).toBe(9);
});

test("with the lights off, or for a light that is not theirs, red lasts for ever", () => {
  const signals = new Signals(crossroads, timing);
  colorsAt(signals, 0);

  expect(signals.sureRedFor(99)).toBe(Infinity);
  signals.enabled = false;
  expect(signals.sureRedFor(1)).toBe(Infinity);
});

test("the phase a taxi wants comes next, out of turn", () => {
  const threeWay = [light(1, 0, 0), light(2, 5, 60), light(3, 10, 120)];
  const signals = new Signals(threeWay, timing);
  colorsAt(signals, 0);

  expect(colorsAt(signals, 9, [3])).toEqual({ 1: "red", 2: "red", 3: "green" });
});
